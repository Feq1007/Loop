"""通用内容解析任务执行器（content.parse）。

职责边界：
- 只把原始内容与解析结果写入工作空间（临时会话空间或已绑定任务空间）；
- 不登记 task artifact / asset / knowledge，这些在用户确认生成 Idea 后由 TS Core 统一处理；
- 能力不可用时诚实失败/降级，不生成模拟 ASR 文本。
"""

import asyncio
import json
import mimetypes
import os
import re
import shutil
import subprocess
import time
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx

from ..config import (
    ASR_MODE,
    RUNTIME_FETCH_ALLOWLIST,
    SENSEVOICE_CLI_ARGS,
    SENSEVOICE_CLI_PATH,
    SENSEVOICE_MODEL_PATH,
    VAULT_ROOT,
)
from ..mcp_client import WorkbenchMcpClient
from ..runtime.tools import (
    VIDEO_PLATFORM_HOSTS,
    _assert_safe_url,
    _is_inside,
    _sanitize_filename,
    _strip_html,
)

mcp = WorkbenchMcpClient()

MAX_PARSE_DOWNLOAD_BYTES = int(os.getenv("PARSE_MAX_DOWNLOAD_MB", "1024")) * 1024 * 1024
TEXT_PREVIEW_LIMIT = 30_000
VIDEO_EXTENSIONS = {".mp4", ".mkv", ".webm", ".mov", ".avi", ".m4v", ".flv"}
AUDIO_EXTENSIONS = {".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg"}
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp"}
SUBTITLE_EXTENSIONS = {".vtt", ".srt"}


class ParseJobError(Exception):
    def __init__(self, code: str, message: str, retryable: bool = False):
        super().__init__(message)
        self.code = code
        self.retryable = retryable


def _inside_vault(path_obj: Path) -> bool:
    try:
        resolved = path_obj.resolve()
        return resolved == VAULT_ROOT.resolve() or _is_inside(VAULT_ROOT.resolve(), resolved)
    except Exception:
        return False


def _safe_url_or_error(url: str):
    try:
        return _assert_safe_url(url)
    except ValueError as exc:
        msg = str(exc)
        if "UNSUPPORTED_URL_SCHEME" in msg:
            raise ParseJobError("UNSUPPORTED_URL_SCHEME", msg, retryable=False)
        raise ParseJobError("SSRF_BLOCKED", msg, retryable=False)


_RESOLVED_TOOLS: Dict[str, Optional[str]] = {}


def _resolve_executable(name: str) -> Optional[str]:
    """解析可执行文件；Windows 下兼容 npm 生成的 .bat/.cmd 包装脚本。

    subprocess 以参数列表调用 .bat 可能失败，因此读取包装脚本中的真实 .exe 路径。
    """
    if name in _RESOLVED_TOOLS:
        return _RESOLVED_TOOLS[name]
    found = shutil.which(name)
    resolved: Optional[str] = found
    if found and Path(found).suffix.lower() in (".bat", ".cmd"):
        try:
            text = Path(found).read_text(encoding="utf-8", errors="replace")
            m = re.search(r'"([^"\r\n]+?\.exe)"', text, re.IGNORECASE)
            if m and Path(m.group(1)).exists():
                resolved = m.group(1)
        except Exception:
            pass
    _RESOLVED_TOOLS[name] = resolved
    return resolved


def _capabilities() -> Dict[str, bool]:
    cli_exists = bool(SENSEVOICE_CLI_PATH) and (
        Path(SENSEVOICE_CLI_PATH).exists() or shutil.which(SENSEVOICE_CLI_PATH) is not None
    )
    model_exists = bool(SENSEVOICE_MODEL_PATH) and Path(SENSEVOICE_MODEL_PATH).exists()
    return {
        "yt_dlp": _resolve_executable("yt-dlp") is not None,
        "ffmpeg": _resolve_executable("ffmpeg") is not None,
        "asr": bool(cli_exists and model_exists and ASR_MODE == "cli"),
        "ocr": shutil.which("tesseract") is not None,
    }


async def _report(
    job_id: str,
    status: str,
    progress: int,
    message: str,
    result: Optional[Dict[str, Any]] = None,
    error_message: Optional[str] = None,
) -> None:
    payload: Dict[str, Any] = {
        "jobId": job_id,
        "status": status,
        "progress": progress,
        "message": message,
    }
    if result is not None:
        payload["result"] = result
    if error_message is not None:
        payload["errorMessage"] = error_message
    try:
        await mcp.call_tool("workbench.jobs.report_progress", payload)
    except Exception:
        # 进度上报失败不阻塞解析主流程（最终状态由后续上报/对账兜底）
        pass


def _find_files(root: Path) -> List[Path]:
    if not root.exists():
        return []
    return [p for p in root.rglob("*") if p.is_file()]


def _prefer_file(files: List[Path], exts: set, prefer_terms: Optional[List[str]] = None) -> Optional[Path]:
    candidates = [p for p in files if p.suffix.lower() in exts]
    if not candidates:
        return None
    if prefer_terms:
        for term in prefer_terms:
            for p in candidates:
                if term.lower() in p.name.lower():
                    return p
    return max(candidates, key=lambda p: p.stat().st_size)


def _parse_subtitle_text(path: Path) -> str:
    try:
        raw = path.read_text(encoding="utf-8", errors="replace")
    except Exception:
        return ""
    lines: List[str] = []
    for line in raw.splitlines():
        s = line.strip()
        if not s:
            continue
        if s.upper().startswith("WEBVTT") or s.startswith("NOTE "):
            continue
        if re.match(r"^\d+$", s):
            continue
        if "-->" in s:
            continue
        if s.startswith("Kind:") or s.startswith("Language:"):
            continue
        lines.append(s)
    return "\n".join(lines)


def _read_text_best_effort(path: Path, limit_chars: int = TEXT_PREVIEW_LIMIT) -> str:
    try:
        with path.open("r", encoding="utf-8", errors="replace") as fp:
            data = fp.read(limit_chars + 1)
        return data[:limit_chars]
    except Exception:
        return ""


def _classify_content(source_type: str, content_type: str, path: Optional[Path]) -> str:
    ctype = (content_type or "").lower()
    ext = (path.suffix.lower() if path else "")
    if ctype.startswith("video/") or ext in VIDEO_EXTENSIONS:
        return "video"
    if ctype.startswith("audio/") or ext in AUDIO_EXTENSIONS:
        return "audio"
    if ctype.startswith("image/") or ext in IMAGE_EXTENSIONS:
        return "image"
    if "html" in ctype or ext in {".html", ".htm"}:
        return "html"
    if (
        ctype.startswith("text/")
        or ctype in ("application/json", "application/xml", "application/javascript")
        or ext in {".txt", ".md", ".markdown", ".json", ".csv", ".log", ".xml", ".yaml", ".yml"}
    ):
        return "text"
    if ext in {".pdf", ".docx", ".doc", ".xlsx", ".ppt", ".pptx"}:
        raise ParseJobError(
            "PARSER_UNAVAILABLE",
            f"当前未配置 {ext} 文档解析依赖，暂无法解析该类型（后续可在解析器配置中启用）",
            retryable=True,
        )
    raise ParseJobError("UNSUPPORTED_CONTENT_TYPE", f"暂不支持的内容类型: {ctype or ext or 'unknown'}", retryable=False)


async def _download_http_simple(url: str, target_dir: Path) -> Dict[str, Any]:
    parsed = _safe_url_or_error(url)
    host = (parsed.hostname or "").lower()
    use_proxy = host not in RUNTIME_FETCH_ALLOWLIST
    async with httpx.AsyncClient(
        timeout=120.0,
        follow_redirects=True,
        trust_env=use_proxy,
        headers={"User-Agent": "WorkPlatformAI-v3-Parse/1.0"},
    ) as client:
        async with client.stream("GET", url) as resp:
            _safe_url_or_error(str(resp.url))
            resp.raise_for_status()
            ctype = (resp.headers.get("content-type") or "application/octet-stream").split(";")[0].strip()
            inferred = ""
            cd = resp.headers.get("content-disposition", "")
            m = re.search(r'filename="?([^";]+)"?', cd, re.IGNORECASE)
            if m:
                inferred = m.group(1)
            if not inferred:
                inferred = Path(resp.url.path).name or f"download_{uuid.uuid4().hex[:8]}"
            inferred = _sanitize_filename(inferred, f"download_{uuid.uuid4().hex[:8]}.bin")
            if not Path(inferred).suffix:
                guessed = mimetypes.guess_extension(ctype) or ".bin"
                inferred += guessed
            out_file = (target_dir / inferred).resolve()
            if not _inside_vault(out_file):
                raise ParseJobError("PATH_TRAVERSAL_BLOCKED", "下载目标路径超出 Vault")
            total = 0
            with out_file.open("wb") as fp:
                async for chunk in resp.aiter_bytes(chunk_size=65536):
                    total += len(chunk)
                    if total > MAX_PARSE_DOWNLOAD_BYTES:
                        fp.close()
                        out_file.unlink(missing_ok=True)
                        raise ParseJobError(
                            "FILE_TOO_LARGE",
                            f"下载内容超过上限 {MAX_PARSE_DOWNLOAD_BYTES} 字节",
                            retryable=False,
                        )
                    fp.write(chunk)
            return {
                "path": str(out_file),
                "contentType": ctype,
                "url": str(resp.url),
                "sizeBytes": total,
            }


def _run_cmd(argv: List[str], timeout: int) -> subprocess.CompletedProcess:
    return subprocess.run(
        argv,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=timeout,
    )


async def _download_url(url: str, source_dir: Path, caps: Dict[str, bool]) -> Dict[str, Any]:
    parsed = _safe_url_or_error(url)
    host = (parsed.hostname or "").lower()
    is_video_site = any(host == vh or host.endswith("." + vh) for vh in VIDEO_PLATFORM_HOSTS)
    is_manifest = parsed.path.lower().endswith(".m3u8")

    if (is_video_site or is_manifest) and caps.get("yt_dlp"):
        out_tpl = str(source_dir / "video_%(id)s.%(ext)s")
        argv = [
            "yt-dlp",
            "--no-playlist",
            "--write-info-json",
            "--write-subs",
            "--write-auto-subs",
            "--sub-langs",
            "all",
            "--sub-format",
            "vtt/srt/best",
            "--max-filesize",
            f"{max(1, MAX_PARSE_DOWNLOAD_BYTES // (1024 * 1024))}M",
            "-o",
            out_tpl,
            url,
        ]
        try:
            proc = await asyncio.to_thread(_run_cmd, argv, 600)
        except subprocess.TimeoutExpired:
            raise ParseJobError("TIMEOUT", "yt-dlp 下载超时")
        except Exception as exc:
            raise ParseJobError("DOWNLOAD_FAILED", f"yt-dlp 启动失败: {exc}", retryable=True)
        if proc.returncode != 0:
            err = (proc.stderr or proc.stdout or "")[-600:]
            raise ParseJobError("DOWNLOAD_FAILED", f"yt-dlp 下载失败: {err}", retryable=True)
        files = _find_files(source_dir)
        media = None
        for p in files:
            if p.suffix.lower() in VIDEO_EXTENSIONS | AUDIO_EXTENSIONS:
                if not p.name.endswith(".info.json"):
                    media = p
                    if media.suffix.lower() in VIDEO_EXTENSIONS:
                        break
        if not media:
            info_files = [p for p in files if p.name.endswith(".info.json")]
            subtitles = [p for p in files if p.suffix.lower() in SUBTITLE_EXTENSIONS]
            if info_files or subtitles:
                return {
                    "path": None,
                    "contentType": "video/mp4" if is_video_site else "application/octet-stream",
                    "url": url,
                    "sizeBytes": 0,
                    "downloadMode": "yt-dlp-metadata-only",
                    "partial": True,
                }
            raise ParseJobError("DOWNLOAD_FAILED", "yt-dlp 未产出可解析文件", retryable=True)
        ctype = mimetypes.guess_type(media.name)[0] or "video/mp4"
        return {
            "path": str(media),
            "contentType": ctype,
            "url": url,
            "sizeBytes": media.stat().st_size,
            "downloadMode": "yt-dlp",
        }

    if is_video_site and not caps.get("yt_dlp"):
        raise ParseJobError("PARSER_UNAVAILABLE", "未安装 yt-dlp，无法下载该视频站点内容", retryable=True)

    try:
        out = await _download_http_simple(url, source_dir)
    except ParseJobError:
        raise
    except Exception as exc:
        raise ParseJobError("DOWNLOAD_FAILED", f"下载失败: {exc}", retryable=True)
    out["downloadMode"] = "http_stream"
    return out


def _parse_info_json(source_dir: Path) -> Dict[str, Any]:
    info_files = sorted(source_dir.glob("*.info.json"))
    if not info_files:
        return {}
    try:
        data = json.loads(info_files[0].read_text(encoding="utf-8", errors="replace"))
        return {
            "title": data.get("title"),
            "uploader": data.get("uploader") or data.get("channel"),
            "durationSeconds": data.get("duration"),
            "webpageUrl": data.get("webpage_url"),
            "id": data.get("id"),
            "description": data.get("description"),
        }
    except Exception:
        return {}


def _extract_keyframes(media_path: Optional[Path], job_dir: Path, caps: Dict[str, bool]) -> tuple[Optional[Path], List[str]]:
    ffmpeg_bin = _resolve_executable("ffmpeg")
    if not media_path or not media_path.exists() or not caps.get("ffmpeg") or not ffmpeg_bin:
        return None, []
    kf_dir = job_dir / "keyframes"
    kf_dir.mkdir(parents=True, exist_ok=True)
    warnings: List[str] = []
    try:
        cmd = [
            ffmpeg_bin,
            "-y",
            "-i",
            str(media_path),
            "-vf",
            "select='gt(scene,0.35)',scale=480:-1",
            "-vsync",
            "vfr",
            str(kf_dir / "shot_%03d.jpg"),
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
        if proc.returncode != 0:
            warnings.append(f"ffmpeg 抽帧失败: {(proc.stderr or '')[-200:]}")
            shutil.rmtree(kf_dir, ignore_errors=True)
            return None, warnings
    except Exception as exc:
        warnings.append(f"ffmpeg 抽帧异常: {exc}")
        shutil.rmtree(kf_dir, ignore_errors=True)
        return None, warnings
    files = sorted(kf_dir.glob("*.jpg"))
    if not files:
        shutil.rmtree(kf_dir, ignore_errors=True)
        return None, warnings
    return kf_dir, warnings


async def _maybe_asr(media_path: Optional[Path], job_dir: Path, caps: Dict[str, bool]) -> tuple[Optional[str], List[str]]:
    if not media_path or not media_path.exists():
        return None, []
    if not caps.get("asr"):
        return None, ["ASR 未配置，仅使用平台字幕与元信息解析视频内容"]
    wav_path = job_dir / "audio_16k.wav"
    try:
        from ..media_runner import _extract_16k_wav, _invoke_sensevoice_cli

        ok = await asyncio.to_thread(_extract_16k_wav, media_path, wav_path)
        if not ok or not wav_path.exists():
            return None, ["ffmpeg 音轨提取失败，跳过本地 ASR"]
        out = await asyncio.to_thread(_invoke_sensevoice_cli, wav_path)
        lines = out.get("lines") or []
        return "\n".join(lines), []
    except Exception as exc:
        return None, [f"本地 ASR 转写失败: {str(exc)[:200]}"]


def _render_markdown(
    source_type: str,
    title: str,
    source: Dict[str, Any],
    metadata: Dict[str, Any],
    body: str,
    warnings: List[str],
    capabilities: Dict[str, bool],
) -> str:
    lines = [
        f"# {title or '未命名内容'}",
        "",
        f"> 来源类型：{source_type}",
    ]
    if source.get("type") == "url":
        lines.append(f"> 来源链接：{source.get('url')}")
    elif source.get("vaultPath"):
        lines.append(f"> 来源文件：{source.get('vaultPath')}")
    if metadata:
        lines.append("")
        lines.append("## 基础元信息")
        for k, v in metadata.items():
            if v not in (None, "", [], {}):
                lines.append(f"- **{k}**: {v}")
    lines.append("")
    lines.append("## 能力与解析说明")
    lines.append(
        "- 解析能力：" + ", ".join(f"{k}={'yes' if v else 'no'}" for k, v in capabilities.items())
    )
    if warnings:
        for w in warnings:
            lines.append(f"- ⚠️ {w}")
    else:
        lines.append("- 未发现解析警告。")
    lines.append("")
    lines.append("## 解析内容")
    lines.append(body.strip() if body and body.strip() else "（未提取到正文内容）")
    lines.append("")
    return "\n".join(lines)


async def _parse_video(
    job_id: str,
    job_dir: Path,
    source_dir: Path,
    media: Optional[Path],
    source: Dict[str, Any],
    source_type: str,
    caps: Dict[str, bool],
) -> Dict[str, Any]:
    info = _parse_info_json(source_dir)
    warnings: List[str] = []
    title = info.get("title") or (media.stem if media else "视频内容")
    files = _find_files(source_dir)
    subtitles = [p for p in files if p.suffix.lower() in SUBTITLE_EXTENSIONS]

    chosen_subs: List[Path] = []
    if subtitles:
        zh = [p for p in subtitles if re.search(r"(zh|chs|cht|中文)", p.name, re.IGNORECASE)]
        en = [p for p in subtitles if re.search(r"(en|english)", p.name, re.IGNORECASE)]
        chosen_subs = (zh or en or subtitles)[:2]
    transcript_parts: List[Dict[str, Any]] = []
    for sub in chosen_subs:
        text = _parse_subtitle_text(sub)
        if text.strip():
            transcript_parts.append({"file": sub.name, "text": text})
    full_text = "\n\n".join(x["text"] for x in transcript_parts)

    asr_text, asr_warnings = await _maybe_asr(media, job_dir, caps)
    warnings.extend(asr_warnings)
    if asr_text and asr_text.strip():
        full_text = (full_text + "\n\n[ASR 转写]\n" + asr_text).strip()
        transcript_parts.append({"file": "asr", "text": asr_text})
    if not full_text.strip():
        warnings.append("未获取到字幕或可用的 ASR 转写，视频内容初步分析将受限于元信息/关键帧")

    keyframes_dir, kf_warnings = _extract_keyframes(media, job_dir, caps)
    warnings.extend(kf_warnings)

    transcript_path = job_dir / "transcript.json"
    transcript_path.write_text(
        json.dumps(
            {
                "source": source.get("url") or source.get("vaultPath"),
                "title": title,
                "subtitles": transcript_parts,
                "fullText": full_text,
                "asrMode": "config_cli" if (asr_text and caps.get("asr")) else "none",
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )

    metadata = {
        "标题": title,
        "作者/来源": info.get("uploader"),
        "时长(秒)": info.get("durationSeconds"),
        "原页面": info.get("webpageUrl") or source.get("url"),
        "本地文件": media.name if media else None,
        "字幕文件": ", ".join(p.name for p in chosen_subs) or None,
        "关键帧目录": str(keyframes_dir.relative_to(job_dir)).replace("\\", "/") if keyframes_dir else None,
        "文件大小(字节)": media.stat().st_size if media else None,
    }
    body_parts: List[str] = []
    if info.get("description"):
        body_parts.append("### 简介\n" + str(info["description"])[:4000])
    if full_text.strip():
        body_parts.append("### 转写/字幕文本\n" + full_text[:TEXT_PREVIEW_LIMIT])
    elif keyframes_dir:
        kf_files = sorted(keyframes_dir.glob("*.jpg"))
        body_parts.append(
            "### 关键帧\n" + "\n".join(f"- {p.name}" for p in kf_files[:20])
        )
    body_parts.append("### 结构化数据\n- 见同目录 transcript.json / result.json")
    return {
        "title": title,
        "markdown": _render_markdown("video", title, source, metadata, "\n\n".join(body_parts), warnings, caps),
        "metadata": metadata,
        "warnings": warnings,
        "capabilities": caps,
        "transcriptPath": str(transcript_path.relative_to(VAULT_ROOT.resolve())).replace("\\", "/"),
        "keyframesDir": str(keyframes_dir.relative_to(VAULT_ROOT.resolve())).replace("\\", "/") if keyframes_dir else None,
        "sourceType": "video",
    }


async def _parse_text_or_html(
    path: Path,
    content_type: str,
    source: Dict[str, Any],
    caps: Dict[str, bool],
) -> Dict[str, Any]:
    raw = _read_text_best_effort(path)
    title = path.stem
    body = raw
    kind = "text"
    if "html" in content_type.lower() or path.suffix.lower() in {".html", ".htm"}:
        kind = "html"
        html_title, text = _strip_html(raw)
        title = html_title or title
        body = text
    elif path.suffix.lower() in {".json", ".csv", ".xml", ".yaml", ".yml"}:
        kind = path.suffix.lower().lstrip(".")
    warnings: List[str] = []
    if len(raw) >= TEXT_PREVIEW_LIMIT:
        warnings.append(f"文本超过 {TEXT_PREVIEW_LIMIT} 字符，结果仅保留前段内容")
    metadata = {
        "标题": title,
        "文件": path.name,
        "类型": content_type or kind,
        "大小(字节)": path.stat().st_size,
        "链接": source.get("url"),
    }
    markdown = _render_markdown(kind, title, source, metadata, body, warnings, caps)
    return {
        "title": title,
        "markdown": markdown,
        "metadata": metadata,
        "warnings": warnings,
        "capabilities": caps,
        "sourceType": kind,
    }


def _parse_media_metadata_only(path: Optional[Path], content_type: str, source: Dict[str, Any], caps: Dict[str, bool], kind: str) -> Dict[str, Any]:
    title = path.stem if path else (Path(str(source.get("url", "media"))).stem or "媒体内容")
    warnings: List[str] = []
    if kind == "image":
        warnings.append("未配置 OCR/视觉能力，仅提取图片文件元信息（后续可在解析器配置中启用）")
    else:
        warnings.append("未配置音频 ASR 能力，仅提取音频文件元信息（后续可在解析器配置中启用）")
    metadata = {
        "标题": title,
        "文件": path.name if path else None,
        "类型": content_type or kind,
        "大小(字节)": path.stat().st_size if path else None,
        "链接": source.get("url"),
    }
    markdown = _render_markdown(kind, title, source, metadata, "（当前仅提取基础元信息）", warnings, caps)
    return {
        "title": title,
        "markdown": markdown,
        "metadata": metadata,
        "warnings": warnings,
        "capabilities": caps,
        "sourceType": kind,
    }


async def execute_content_parse_job(job_id: str, task_id: str, params: Dict[str, Any]) -> Dict[str, Any]:
    started = time.monotonic()
    workspace_path = str(params.get("workspacePath") or params.get("workspace_path") or "").strip()
    source = params.get("source") or {}
    caps = _capabilities()
    workspace_dir: Optional[Path] = None
    job_dir: Optional[Path] = None
    source_type_hint = "unknown"

    try:
        if not workspace_path:
            raise ParseJobError("INVALID_SOURCE", "缺少 workspacePath，无法确定解析文件存放位置")
        workspace_dir = (VAULT_ROOT / workspace_path).resolve()
        if not _inside_vault(workspace_dir):
            raise ParseJobError("PATH_TRAVERSAL_BLOCKED", "解析工作空间超出 Vault 范围")
        workspace_dir.mkdir(parents=True, exist_ok=True)
        safe_job_id = _sanitize_filename(job_id, f"job_{uuid.uuid4().hex[:8]}")
        job_dir = (workspace_dir / "parse" / safe_job_id).resolve()
        if not _inside_vault(job_dir):
            raise ParseJobError("PATH_TRAVERSAL_BLOCKED", "解析任务目录超出 Vault 范围")
        source_dir = job_dir / "source"
        source_dir.mkdir(parents=True, exist_ok=True)

        # 幂等：已终态任务直接跳过
        try:
            existing = await mcp.api_get(f"/api/v1/jobs/{job_id}")
            if isinstance(existing, dict) and existing.get("status") in ("completed", "failed", "canceled"):
                return {"ok": True, "skipped": True, "status": existing.get("status")}
        except Exception:
            pass

        await _report(job_id, "running", 5, "解析任务已接管，正在获取来源...")

        ctype = str(source.get("mimeType") or "")
        media_path: Optional[Path] = None
        download_meta: Dict[str, Any] = {}
        if source.get("type") == "url":
            url = str(source.get("url") or "").strip()
            if not url:
                raise ParseJobError("INVALID_SOURCE", "缺少 URL")
            await _report(job_id, "running", 15, "正在下载链接内容...")
            download_meta = await _download_url(url, source_dir, caps)
            media_path = Path(download_meta["path"]) if download_meta.get("path") else None
            ctype = str(download_meta.get("contentType") or ctype)
            source_type_hint = "url"
        else:
            vault_path = str(source.get("vaultPath") or "").strip()
            if not vault_path:
                raise ParseJobError("INVALID_SOURCE", "缺少附件/文件路径")
            full = (VAULT_ROOT / vault_path).resolve()
            if not _inside_vault(full) or not full.exists() or not full.is_file():
                raise ParseJobError("INVALID_SOURCE", f"来源文件不存在或越界: {vault_path}")
            media_path = full
            if not ctype:
                ctype = mimetypes.guess_type(full.name)[0] or ""
            source_type_hint = "file"

        await _report(job_id, "running", 45, "来源获取完成，正在识别类型并解析...")
        kind = _classify_content(source_type_hint, ctype, media_path)
        if kind == "video":
            parsed = await _parse_video(job_id, job_dir, source_dir, media_path, source, kind, caps)
        elif kind in ("html", "text", "json", "csv", "xml", "yaml", "yml"):
            if not media_path:
                raise ParseJobError("PARSE_FAILED", "文本类来源缺少可读取文件")
            parsed = await _parse_text_or_html(media_path, ctype, source, caps)
        elif kind == "image":
            parsed = _parse_media_metadata_only(media_path, ctype, source, caps, "image")
        elif kind == "audio":
            parsed = _parse_media_metadata_only(media_path, ctype, source, caps, "audio")
        else:
            raise ParseJobError("UNSUPPORTED_CONTENT_TYPE", f"暂不支持的内容类型: {kind}")

        result_md_path = job_dir / "result.md"
        result_json_path = job_dir / "result.json"
        result_md_path.write_text(parsed["markdown"], encoding="utf-8")
        source_rel = str(media_path.relative_to(VAULT_ROOT.resolve())).replace("\\", "/") if media_path else None
        result_json: Dict[str, Any] = {
            "sourceType": parsed.get("sourceType") or kind,
            "title": parsed.get("title"),
            "workspaceKind": params.get("workspaceKind") or "session_temp",
            "workspacePath": workspace_path,
            "source": source,
            "download": download_meta,
            "originalVaultPath": source_rel,
            "parsedDocumentPath": str(result_md_path.relative_to(VAULT_ROOT.resolve())).replace("\\", "/"),
            "parsedJsonPath": str(result_json_path.relative_to(VAULT_ROOT.resolve())).replace("\\", "/"),
            "transcriptPath": parsed.get("transcriptPath"),
            "keyframesDir": parsed.get("keyframesDir"),
            "knowledgeSourceId": None,
            "capabilities": parsed.get("capabilities") or caps,
            "warnings": parsed.get("warnings") or [],
            "errorCode": None,
            "retryable": False,
            "materializedTaskId": None,
            "materializedAt": None,
            "elapsedSeconds": round(time.monotonic() - started, 2),
        }
        result_json_path.write_text(json.dumps(result_json, ensure_ascii=False, indent=2), encoding="utf-8")

        await _report(job_id, "completed", 100, "内容解析完成", result=result_json)
        return {"ok": True, "jobId": job_id, "result": result_json}

    except ParseJobError as exc:
        error_result = {
            "errorCode": exc.code,
            "retryable": exc.retryable,
            "workspacePath": workspace_path,
        }
        await _report(job_id, "failed", 100, f"解析失败: {exc.code}", result=error_result, error_message=str(exc))
        return {"ok": False, "jobId": job_id, "errorCode": exc.code, "errorMessage": str(exc)}
    except Exception as exc:
        error_result = {
            "errorCode": "PARSE_FAILED",
            "retryable": True,
            "workspacePath": workspace_path,
        }
        await _report(
            job_id,
            "failed",
            100,
            "解析失败",
            result=error_result,
            error_message=f"{type(exc).__name__}: {str(exc)[:500]}",
        )
        return {"ok": False, "jobId": job_id, "errorCode": "PARSE_FAILED", "errorMessage": str(exc)}
