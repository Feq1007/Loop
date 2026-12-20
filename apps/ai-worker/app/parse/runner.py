"""通用内容解析任务执行器（content.parse）。

职责边界：
- 只把原始内容与解析结果写入工作空间（临时会话空间或已绑定任务空间）；
- 不登记 task artifact / asset / knowledge，这些在用户确认生成 Idea 后由 TS Core 统一处理；
- 能力不可用时诚实失败/降级，不生成模拟 ASR 文本。
"""

import asyncio
import base64
import html
import json
import mimetypes
import os
import re
import shutil
import socket
import subprocess
import time
import urllib.parse
import uuid
import zipfile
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
from ..http_client import http_client_scope
from ..mcp_client import WorkbenchMcpClient
from .documents import extract_document_text
from ..runtime.tools import (
    VIDEO_PLATFORM_HOSTS,
    _assert_safe_url,
    _is_inside,
    _sanitize_filename,
    _strip_html,
)

mcp = WorkbenchMcpClient()

MAX_PARSE_DOWNLOAD_BYTES = int(os.getenv("PARSE_MAX_DOWNLOAD_MB", "1024")) * 1024 * 1024
MAX_GITHUB_ARCHIVE_BYTES = min(
    MAX_PARSE_DOWNLOAD_BYTES,
    int(os.getenv("PARSE_MAX_GITHUB_ARCHIVE_MB", "100")) * 1024 * 1024,
)
MAX_KEYFRAMES = max(1, int(os.getenv("PARSE_MAX_KEYFRAMES", "20")))
UMI_OCR_URL = os.getenv("UMI_OCR_URL", "http://127.0.0.1:1260/api/ocr").strip()
YTDLP_COOKIES_FILE = os.getenv("YTDLP_COOKIES_FILE", "").strip()
TEXT_PREVIEW_LIMIT = 30_000
HTML_RAW_READ_LIMIT = 2_000_000
GITHUB_API_MAX_BYTES = 1_500_000
GITHUB_RESERVED_OWNERS = {
    "about",
    "collections",
    "events",
    "explore",
    "features",
    "login",
    "marketplace",
    "notifications",
    "orgs",
    "pricing",
    "search",
    "settings",
    "signup",
    "sponsors",
    "topics",
    "trending",
    "users",
}
VIDEO_EXTENSIONS = {".mp4", ".mkv", ".webm", ".mov", ".avi", ".m4v", ".flv"}
AUDIO_EXTENSIONS = {".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg"}
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp"}
SUBTITLE_EXTENSIONS = {".vtt", ".srt"}

PARSE_MAX_CONCURRENCY = max(1, int(os.getenv("PARSE_MAX_CONCURRENCY", "2")))
_PARSE_SEMAPHORE: Optional[asyncio.Semaphore] = None


def _get_parse_semaphore() -> asyncio.Semaphore:
    global _PARSE_SEMAPHORE
    if _PARSE_SEMAPHORE is None:
        _PARSE_SEMAPHORE = asyncio.Semaphore(PARSE_MAX_CONCURRENCY)
    return _PARSE_SEMAPHORE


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


def _resolve_executable(name: str) -> Optional[str]:
    """解析可执行文件；Windows 下兼容 npm 生成的 .bat/.cmd 包装脚本。

    subprocess 以参数列表调用 .bat 可能失败，因此读取包装脚本中的真实 .exe 路径。
    每次调用重新探测 PATH/包装脚本，避免进程内缓存导致热更新配置后不生效。
    """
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
    return resolved


def _http_port_open(url: str, timeout: float = 0.3) -> bool:
    try:
        parsed = urllib.parse.urlparse(url)
        host = parsed.hostname
        if not host:
            return False
        port = parsed.port or (443 if parsed.scheme == "https" else 80)
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except Exception:
        return False


def _umi_ocr_available() -> bool:
    return bool(UMI_OCR_URL) and _http_port_open(UMI_OCR_URL)


def _capabilities() -> Dict[str, bool]:
    cli_exists = bool(SENSEVOICE_CLI_PATH) and (
        Path(SENSEVOICE_CLI_PATH).exists() or shutil.which(SENSEVOICE_CLI_PATH) is not None
    )
    model_exists = bool(SENSEVOICE_MODEL_PATH) and Path(SENSEVOICE_MODEL_PATH).exists()
    umi_ocr = _umi_ocr_available()
    tesseract = _resolve_executable("tesseract") is not None
    return {
        "yt_dlp": _resolve_executable("yt-dlp") is not None,
        "ffmpeg": _resolve_executable("ffmpeg") is not None,
        "asr": bool(cli_exists and model_exists and ASR_MODE == "cli"),
        "ocr": bool(umi_ocr or tesseract),
        "umi_ocr": umi_ocr,
        "tesseract": tesseract,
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


def _collect_new_download_files(
    source_dir: Path, before_files: set
) -> tuple[List[Path], List[Path], int]:
    """统计 yt-dlp 本次新产出文件总大小；超过总上限时清理新文件并抛错。"""
    files = _find_files(source_dir)
    new_files = [p for p in files if p not in before_files]
    total_bytes = sum(p.stat().st_size for p in new_files)
    if total_bytes > MAX_PARSE_DOWNLOAD_BYTES:
        for p in new_files:
            try:
                p.unlink(missing_ok=True)
            except Exception:
                pass
        raise ParseJobError(
            "FILE_TOO_LARGE",
            f"yt-dlp 下载总大小 {total_bytes} 超过上限 {MAX_PARSE_DOWNLOAD_BYTES} 字节",
            retryable=False,
        )
    return files, new_files, total_bytes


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


def _clean_subtitle_text(raw: str) -> str:
    text = re.sub(r"<[^>]+>", "", raw or "")
    text = html.unescape(text)
    return re.sub(r"\s+", " ", text).strip()


def _parse_subtitle_cues(path: Path) -> List[Dict[str, str]]:
    """解析 VTT/SRT 字幕为带 start/end 的结构化段落，保留时间戳。"""
    try:
        raw = path.read_text(encoding="utf-8", errors="replace").replace("\ufeff", "")
    except Exception:
        return []
    raw = raw.replace("\r\n", "\n").replace("\r", "\n")
    blocks = re.split(r"\n\s*\n", raw)
    cues: List[Dict[str, str]] = []
    for block in blocks:
        lines = [ln.strip() for ln in block.split("\n")]
        # 跳过 WEBVTT 头、NOTE/STYLE/REGION 块与空行
        while lines and (
            not lines[0]
            or lines[0].upper().startswith("WEBVTT")
            or lines[0].upper().startswith("NOTE")
            or lines[0].upper().startswith("STYLE")
            or lines[0].upper().startswith("REGION")
        ):
            lines.pop(0)
        if not lines:
            continue
        ts_idx = next((i for i, ln in enumerate(lines) if "-->" in ln), -1)
        if ts_idx < 0:
            continue
        ts_line = lines[ts_idx]
        left, right = ts_line.split("-->", 1)
        start = left.strip().split(" ")[0] if left.strip() else ""
        right_parts = right.strip().split(" ")
        end = right_parts[0] if right_parts else ""
        text = _clean_subtitle_text(" ".join(lines[ts_idx + 1 :]))
        if start and end and text:
            cues.append({"start": start, "end": end, "text": text})
    return cues


def _plain_text_from_cues(cues: List[Dict[str, str]]) -> str:
    return "\n".join(c["text"] for c in cues)


def _timed_text_from_cues(cues: List[Dict[str, str]]) -> str:
    return "\n".join(f"[{c['start']} --> {c['end']}] {c['text']}" for c in cues)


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
    if ext == ".pdf" or ctype == "application/pdf":
        return "pdf"
    if ext == ".docx" or "wordprocessingml.document" in ctype:
        return "docx"
    if ext == ".xlsx" or "spreadsheetml.sheet" in ctype:
        return "xlsx"
    if ext in {".doc", ".ppt", ".pptx"}:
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
    current_url = url
    async with http_client_scope(
        timeout=120.0,
        trust_env=use_proxy,
        headers={
            "User-Agent": "WorkPlatformAI-v3-Parse/1.0",
            "Cache-Control": "no-cache",
            "Pragma": "no-cache",
        },
    ) as client:
        for hop in range(6):
            _safe_url_or_error(current_url)
            async with client.stream("GET", current_url) as resp:
                _safe_url_or_error(str(resp.url))
                if resp.is_redirect:
                    if hop >= 5:
                        raise ParseJobError("TOO_MANY_REDIRECTS", "重定向次数超过上限", retryable=False)
                    location = resp.headers.get("location")
                    if not location:
                        raise ParseJobError("DOWNLOAD_FAILED", "重定向缺少 Location", retryable=True)
                    current_url = urllib.parse.urljoin(str(resp.url), location)
                    continue
                if resp.status_code in (401, 403):
                    raise ParseJobError(
                        "DOWNLOAD_AUTH_REQUIRED",
                        f"HTTP {resp.status_code}：平台要求登录态/Cookie 或签名校验（请检查链接权限，或配置 YTDLP_COOKIES_FILE 后重试）",
                        retryable=True,
                    )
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
    raise ParseJobError("DOWNLOAD_FAILED", "重定向未返回最终响应", retryable=True)


def _run_cmd(argv: List[str], timeout: int) -> subprocess.CompletedProcess:
    return subprocess.run(
        argv,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=timeout,
    )


def _looks_like_auth_error(text: str) -> bool:
    low = (text or "").lower()
    return any(
        marker in low
        for marker in (
            "http error 401",
            "http error 403",
            "401 unauthorized",
            "403 forbidden",
            "forbidden",
            "sign in to confirm",
            "login required",
            "requires authentication",
            "cookies are needed",
            "use --cookies",
            "not available in your country",
        )
    )


def _extract_github_repo(url: str) -> Optional[tuple[str, str]]:
    parsed = urllib.parse.urlparse(url)
    host = (parsed.hostname or "").lower()
    if host not in ("github.com", "www.github.com"):
        return None
    segments = [seg.strip() for seg in parsed.path.split("/") if seg.strip()]
    if len(segments) != 2:
        return None
    owner, repo = segments[0], re.sub(r"\.git$", "", segments[1], flags=re.IGNORECASE)
    if not owner or not repo or owner.lower() in GITHUB_RESERVED_OWNERS:
        return None
    if not re.match(r"^[A-Za-z0-9._-]+$", owner) or not re.match(r"^[A-Za-z0-9._-]+$", repo):
        return None
    return owner, repo


async def _fetch_text_ssrf_safe(
    client: httpx.AsyncClient,
    url: str,
    *,
    headers: Optional[Dict[str, str]] = None,
    max_bytes: int = GITHUB_API_MAX_BYTES,
) -> tuple[int, str, str, str]:
    current_url = url
    req_headers = {
        "Cache-Control": "no-cache",
        "Pragma": "no-cache",
        **(headers or {}),
    }
    for hop in range(6):
        _safe_url_or_error(current_url)
        async with client.stream("GET", current_url, headers=req_headers) as resp:
            _safe_url_or_error(str(resp.url))
            if resp.is_redirect:
                if hop >= 5:
                    raise ParseJobError("TOO_MANY_REDIRECTS", "重定向次数超过上限", retryable=False)
                location = resp.headers.get("location")
                if not location:
                    raise ParseJobError("DOWNLOAD_FAILED", "重定向缺少 Location", retryable=True)
                current_url = urllib.parse.urljoin(str(resp.url), location)
                continue
            chunks: List[bytes] = []
            total = 0
            async for chunk in resp.aiter_bytes(chunk_size=32768):
                total += len(chunk)
                if total > max_bytes:
                    break
                chunks.append(chunk)
            text = b"".join(chunks).decode("utf-8", errors="replace")
            ctype = (resp.headers.get("content-type") or "").split(";")[0].strip()
            return resp.status_code, text, str(resp.url), ctype
    raise ParseJobError("DOWNLOAD_FAILED", "重定向未返回最终响应", retryable=True)


GITHUB_ENTRY_PREVIEW_CANDIDATES = (
    "package.json",
    "pyproject.toml",
    "Cargo.toml",
    "go.mod",
    "index.html",
)
GITHUB_ENTRY_PREVIEW_MAX_BYTES = 32_768


def _extract_github_repo_from_html(
    owner: str,
    repo: str,
    html_text: str,
    url: str,
) -> Dict[str, Any]:
    description = ""
    meta_match = re.search(
        r'<meta[^>]+name=["\']description["\'][^>]+content=["\']([^"\']*)["\']',
        html_text,
        re.IGNORECASE,
    ) or re.search(
        r'<meta[^>]+content=["\']([^"\']*)["\'][^>]+name=["\']description["\']',
        html_text,
        re.IGNORECASE,
    )
    if meta_match:
        cand = html.unescape(meta_match.group(1)).strip()
        if not (
            cand.startswith("Contribute to ")
            and cand.endswith("development by creating an account on GitHub.")
        ):
            description = cand

    default_branch = "main"
    top_contents: List[Dict[str, Any]] = []
    for script_body in re.findall(
        r'<script[^>]+type=["\']application/json["\'][^>]*>(.*?)</script>',
        html_text,
        re.IGNORECASE | re.DOTALL,
    ):
        if "codeViewRepoRoute" not in script_body:
            continue
        try:
            data = json.loads(script_body.strip())
        except Exception:
            continue
        if not isinstance(data, dict):
            continue
        payload = data.get("payload")
        route = None
        if isinstance(payload, dict) and isinstance(payload.get("codeViewRepoRoute"), dict):
            route = payload["codeViewRepoRoute"]
        elif isinstance(data.get("codeViewRepoRoute"), dict):
            route = data["codeViewRepoRoute"]
        if not route:
            continue
        ref_info = route.get("refInfo")
        if isinstance(ref_info, dict) and ref_info.get("name"):
            default_branch = str(ref_info["name"])
        tree = route.get("tree")
        raw_items = tree.get("items") if isinstance(tree, dict) else None
        if isinstance(raw_items, list):
            for item in raw_items[:40]:
                if isinstance(item, dict) and item.get("name"):
                    content_type = str(item.get("contentType") or "").lower()
                    top_contents.append(
                        {
                            "name": str(item["name"]),
                            "type": "dir" if content_type == "directory" else "file",
                            "size": item.get("size"),
                        }
                    )
        break

    article_readme_text = ""
    article_match = re.search(
        r'<article[^>]+class=["\'][^"\']*markdown-body[^"\']*["\'][^>]*>(.*?)</article>',
        html_text,
        re.IGNORECASE | re.DOTALL,
    )
    if article_match:
        _title, stripped = _strip_html(article_match.group(1))
        article_readme_text = stripped.strip()

    return {
        "full_name": f"{owner}/{repo}",
        "description": description or None,
        "default_branch": default_branch,
        "top_contents": top_contents,
        "html_url": url,
        "article_readme_text": article_readme_text,
    }


def _inspect_github_zip(archive_path: Path) -> tuple[int, List[str]]:
    file_count = 0
    sample_files: List[str] = []
    with zipfile.ZipFile(archive_path, "r") as zf:
        for info in zf.infolist():
            if info.is_dir():
                continue
            file_count += 1
            if len(sample_files) < 60:
                raw_name = info.filename.replace("\\", "/").lstrip("/")
                parts = raw_name.split("/", 1)
                rel = parts[1] if len(parts) == 2 and parts[1] else raw_name
                if rel:
                    sample_files.append(rel)
    return file_count, sample_files


async def _download_github_archive(
    owner: str,
    repo: str,
    branch: str,
    source_dir: Path,
) -> Dict[str, Any]:
    branch_seg = urllib.parse.quote(branch or "main", safe="")
    gh_token = os.getenv("GITHUB_TOKEN", "").strip()
    api_headers: Dict[str, str] = {
        "User-Agent": "WorkPlatformAI-v3-Parse/1.0",
        "Accept": "application/vnd.github+json",
    }
    if gh_token:
        api_headers["Authorization"] = f"Bearer {gh_token}"

    candidates = [
        (
            f"https://codeload.github.com/{owner}/{repo}/zip/refs/heads/{branch_seg}",
            {"User-Agent": "WorkPlatformAI-v3-Parse/1.0", "Cache-Control": "no-cache"},
        ),
        (
            f"https://api.github.com/repos/{owner}/{repo}/zipball/{branch_seg}",
            {**api_headers, "Cache-Control": "no-cache"},
        ),
    ]

    safe_name = _sanitize_filename(f"{owner}-{repo}-{branch or 'main'}.zip", "repo_archive.zip")
    if not safe_name.lower().endswith(".zip"):
        safe_name += ".zip"
    out_file = (source_dir / safe_name).resolve()
    if not _inside_vault(out_file):
        raise ParseJobError("PATH_TRAVERSAL_BLOCKED", "源码包目标路径超出 Vault")

    last_error = ""
    for candidate_url, headers in candidates:
        current_url = candidate_url
        parsed = _safe_url_or_error(current_url)
        host = (parsed.hostname or "").lower()
        use_proxy = host not in RUNTIME_FETCH_ALLOWLIST
        try:
            async with http_client_scope(timeout=120.0, trust_env=use_proxy) as client:
                final_resp_url = current_url
                for hop in range(6):
                    _safe_url_or_error(current_url)
                    async with client.stream("GET", current_url, headers=headers) as resp:
                        _safe_url_or_error(str(resp.url))
                        if resp.is_redirect:
                            if hop >= 5:
                                raise ParseJobError("TOO_MANY_REDIRECTS", "源码包重定向次数超过上限", retryable=False)
                            location = resp.headers.get("location")
                            if not location:
                                raise ParseJobError("REPO_ARCHIVE_DOWNLOAD_FAILED", "源码包重定向缺少 Location", retryable=True)
                            current_url = urllib.parse.urljoin(str(resp.url), location)
                            continue
                        if resp.status_code != 200:
                            last_error = f"HTTP {resp.status_code} ({current_url})"
                            break
                        final_resp_url = str(resp.url)
                        total = 0
                        with out_file.open("wb") as fp:
                            async for chunk in resp.aiter_bytes(chunk_size=65536):
                                total += len(chunk)
                                if total > MAX_GITHUB_ARCHIVE_BYTES:
                                    fp.close()
                                    out_file.unlink(missing_ok=True)
                                    raise ParseJobError(
                                        "FILE_TOO_LARGE",
                                        f"GitHub 源码包超过上限 {MAX_GITHUB_ARCHIVE_BYTES // (1024 * 1024)} MB",
                                        retryable=False,
                                    )
                                fp.write(chunk)
                        if total == 0:
                            out_file.unlink(missing_ok=True)
                            last_error = f"empty archive ({final_resp_url})"
                            break
                        try:
                            file_count, sample_files = await asyncio.to_thread(_inspect_github_zip, out_file)
                        except zipfile.BadZipFile:
                            out_file.unlink(missing_ok=True)
                            last_error = f"invalid zip archive ({final_resp_url})"
                            break
                        archive_rel = str(out_file.relative_to(VAULT_ROOT.resolve())).replace("\\", "/")
                        return {
                            "archivePath": archive_rel,
                            "archiveAbsPath": str(out_file),
                            "sizeBytes": total,
                            "fileCount": file_count,
                            "sampleFiles": sample_files,
                            "downloadUrl": final_resp_url,
                        }
        except ParseJobError as exc:
            if exc.code in ("FILE_TOO_LARGE", "SSRF_BLOCKED", "UNSUPPORTED_URL_SCHEME", "PATH_TRAVERSAL_BLOCKED", "TOO_MANY_REDIRECTS"):
                raise
            last_error = str(exc)
        except Exception as exc:
            if out_file.exists():
                out_file.unlink(missing_ok=True)
            last_error = f"{type(exc).__name__}: {str(exc)[:200]}"

    raise ParseJobError(
        "REPO_ARCHIVE_DOWNLOAD_FAILED",
        f"GitHub 源码包下载失败（{owner}/{repo}@{branch}）：{last_error or '无可用下载地址'}",
        retryable=True,
    )


def _write_github_repo_files(
    source_dir: Path,
    url: str,
    repo_record: Dict[str, Any],
    readme_text: str,
    download_mode: str,
    archive_info: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    repo_json_path = (source_dir / "github_repo.json").resolve()
    if not _inside_vault(repo_json_path):
        raise ParseJobError("PATH_TRAVERSAL_BLOCKED", "下载目标路径超出 Vault")
    repo_json_bytes = json.dumps(repo_record, ensure_ascii=False, indent=2).encode("utf-8")
    repo_json_path.write_bytes(repo_json_bytes)

    total_bytes = len(repo_json_bytes)
    readme_rel_path: Optional[str] = None
    if readme_text.strip():
        readme_path = (source_dir / "README.md").resolve()
        if _inside_vault(readme_path):
            readme_bytes = readme_text.encode("utf-8")
            readme_path.write_bytes(readme_bytes)
            total_bytes += len(readme_bytes)
            readme_rel_path = str(readme_path.relative_to(VAULT_ROOT.resolve())).replace("\\", "/")

    result: Dict[str, Any] = {
        "path": str(repo_json_path),
        "contentType": "application/json",
        "url": url,
        "sizeBytes": total_bytes + (int(archive_info["sizeBytes"]) if archive_info else 0),
        "downloadMode": download_mode,
        "readmeVaultPath": readme_rel_path,
    }
    if archive_info:
        result["repoArchivePath"] = archive_info["archivePath"]
        result["repoArchiveBytes"] = int(archive_info["sizeBytes"])
        result["repoArchiveFileCount"] = int(archive_info["fileCount"])
        result["repoArchiveDownloadUrl"] = archive_info.get("downloadUrl")
    return result


async def _try_download_github_repo(
    url: str,
    source_dir: Path,
    download_repo: bool = False,
) -> Optional[Dict[str, Any]]:
    repo_ref = _extract_github_repo(url)
    if not repo_ref:
        return None
    owner, repo = repo_ref
    api_host = "api.github.com"
    use_proxy = api_host not in RUNTIME_FETCH_ALLOWLIST
    base_headers = {
        "User-Agent": "WorkPlatformAI-v3-Parse/1.0",
        "Accept": "application/vnd.github+json",
    }
    gh_token = os.getenv("GITHUB_TOKEN", "").strip()
    if gh_token:
        base_headers["Authorization"] = f"Bearer {gh_token}"

    api_ok = False
    repo_meta: Dict[str, Any] = {}
    default_branch = "main"
    readme_text = ""
    top_contents: List[Dict[str, Any]] = []

    try:
        async with http_client_scope(timeout=25.0, trust_env=use_proxy) as client:
            status, body, _final_url, _ctype = await _fetch_text_ssrf_safe(
                client,
                f"https://api.github.com/repos/{owner}/{repo}",
                headers=base_headers,
            )
            if status == 200:
                parsed_meta = json.loads(body)
                if isinstance(parsed_meta, dict) and parsed_meta.get("full_name"):
                    repo_meta = parsed_meta
                    api_ok = True
                    default_branch = str(repo_meta.get("default_branch") or "main")
                    readme_status, readme_body, _rf, _rc = await _fetch_text_ssrf_safe(
                        client,
                        f"https://api.github.com/repos/{owner}/{repo}/readme",
                        headers={**base_headers, "Accept": "application/vnd.github.raw+json"},
                    )
                    if readme_status == 200 and readme_body.strip():
                        readme_text = readme_body
                    else:
                        raw_status, raw_body, _rrf, _rrc = await _fetch_text_ssrf_safe(
                            client,
                            f"https://raw.githubusercontent.com/{owner}/{repo}/{urllib.parse.quote(default_branch, safe='')}/README.md",
                            headers={"User-Agent": "WorkPlatformAI-v3-Parse/1.0"},
                        )
                        if raw_status == 200 and raw_body.strip():
                            readme_text = raw_body

                    c_status, c_body, _cf, _cc = await _fetch_text_ssrf_safe(
                        client,
                        f"https://api.github.com/repos/{owner}/{repo}/contents",
                        headers=base_headers,
                    )
                    if c_status == 200:
                        try:
                            raw_items = json.loads(c_body)
                            if isinstance(raw_items, list):
                                for item in raw_items[:40]:
                                    if isinstance(item, dict) and item.get("name"):
                                        top_contents.append(
                                            {
                                                "name": str(item.get("name")),
                                                "type": str(item.get("type") or "file"),
                                                "size": item.get("size"),
                                            }
                                        )
                        except Exception:
                            top_contents = []
    except ParseJobError:
        raise
    except Exception:
        api_ok = False

    if api_ok:
        archive_info: Optional[Dict[str, Any]] = None
        if download_repo:
            archive_info = await _download_github_archive(owner, repo, default_branch, source_dir)
        repo_record = {
            "full_name": repo_meta.get("full_name"),
            "description": repo_meta.get("description"),
            "homepage": repo_meta.get("homepage"),
            "language": repo_meta.get("language"),
            "stargazers_count": repo_meta.get("stargazers_count"),
            "forks_count": repo_meta.get("forks_count"),
            "open_issues_count": repo_meta.get("open_issues_count"),
            "default_branch": default_branch,
            "topics": repo_meta.get("topics") or [],
            "license": (repo_meta.get("license") or {}).get("spdx_id")
            if isinstance(repo_meta.get("license"), dict)
            else None,
            "pushed_at": repo_meta.get("pushed_at"),
            "html_url": repo_meta.get("html_url") or url,
            "top_contents": top_contents,
            "has_readme": bool(readme_text.strip()),
            "source_mode": "github_api",
        }
        if archive_info:
            repo_record["repo_archive"] = {
                "path": archive_info["archivePath"],
                "sizeBytes": archive_info["sizeBytes"],
                "fileCount": archive_info["fileCount"],
                "sampleFiles": archive_info["sampleFiles"],
            }
        return _write_github_repo_files(
            source_dir, url, repo_record, readme_text, "github_api", archive_info=archive_info
        )

    # REST API 失败或非 200（例如 403 rate limit / 429 / 404）时，回退抓取 GitHub 仓库 HTML 页面
    use_web_proxy = "github.com" not in RUNTIME_FETCH_ALLOWLIST
    try:
        async with http_client_scope(timeout=25.0, trust_env=use_web_proxy) as client:
            html_status, html_body, _html_final_url, _html_ctype = await _fetch_text_ssrf_safe(
                client,
                f"https://github.com/{owner}/{repo}",
                headers={
                    "User-Agent": "WorkPlatformAI-v3-Parse/1.0",
                    "Accept": "text/html,application/xhtml+xml",
                },
                max_bytes=HTML_RAW_READ_LIMIT,
            )
            if html_status == 404:
                raise ParseJobError(
                    "REPO_NOT_FOUND_OR_PRIVATE",
                    f"GitHub 仓库 {owner}/{repo} 返回 404：仓库可能为私有、刚改为公开尚未同步，或路径/大小写有误",
                    retryable=True,
                )
            if html_status != 200 or not html_body.strip():
                return None

            extracted = _extract_github_repo_from_html(owner, repo, html_body, url)
            default_branch = str(extracted.get("default_branch") or "main")
            top_contents = extracted.get("top_contents") or []
            branch_seg = urllib.parse.quote(default_branch, safe="")

            readme_text = ""
            readme_file_name: Optional[str] = None
            for item in top_contents:
                if item.get("type") == "file":
                    name = str(item.get("name") or "")
                    if name.lower() in ("readme.md", "readme.rst", "readme.txt", "readme"):
                        readme_file_name = name
                        break

            if readme_file_name:
                raw_status, raw_body, _rrf, _rrc = await _fetch_text_ssrf_safe(
                    client,
                    f"https://raw.githubusercontent.com/{owner}/{repo}/{branch_seg}/{urllib.parse.quote(readme_file_name, safe='')}",
                    headers={"User-Agent": "WorkPlatformAI-v3-Parse/1.0"},
                )
                if raw_status == 200 and raw_body.strip():
                    readme_text = raw_body
            if not readme_text.strip() and extracted.get("article_readme_text"):
                readme_text = str(extracted["article_readme_text"])

            entry_previews: List[Dict[str, str]] = []
            if not readme_text.strip() and top_contents:
                file_map = {
                    str(item.get("name")): item
                    for item in top_contents
                    if item.get("type") == "file" and item.get("name")
                }
                picked = [
                    name for name in GITHUB_ENTRY_PREVIEW_CANDIDATES if name in file_map
                ][:2]
                for entry_name in picked:
                    p_status, p_body, _pf, _pc = await _fetch_text_ssrf_safe(
                        client,
                        f"https://raw.githubusercontent.com/{owner}/{repo}/{branch_seg}/{urllib.parse.quote(entry_name, safe='')}",
                        headers={"User-Agent": "WorkPlatformAI-v3-Parse/1.0"},
                        max_bytes=GITHUB_ENTRY_PREVIEW_MAX_BYTES,
                    )
                    if p_status == 200 and p_body.strip():
                        entry_previews.append(
                            {
                                "name": entry_name,
                                "content": p_body[:GITHUB_ENTRY_PREVIEW_MAX_BYTES],
                            }
                        )
    except ParseJobError:
        raise
    except Exception:
        return None

    archive_info: Optional[Dict[str, Any]] = None
    if download_repo:
        archive_info = await _download_github_archive(owner, repo, default_branch, source_dir)

    repo_record = {
        "full_name": extracted.get("full_name") or f"{owner}/{repo}",
        "description": extracted.get("description"),
        "homepage": None,
        "language": None,
        "stargazers_count": None,
        "forks_count": None,
        "open_issues_count": None,
        "default_branch": default_branch,
        "topics": [],
        "license": None,
        "pushed_at": None,
        "html_url": extracted.get("html_url") or url,
        "top_contents": top_contents,
        "has_readme": bool(readme_text.strip()),
        "entry_previews": entry_previews,
        "source_mode": "github_html_fallback",
    }
    if archive_info:
        repo_record["repo_archive"] = {
            "path": archive_info["archivePath"],
            "sizeBytes": archive_info["sizeBytes"],
            "fileCount": archive_info["fileCount"],
            "sampleFiles": archive_info["sampleFiles"],
        }
    return _write_github_repo_files(
        source_dir,
        url,
        repo_record,
        readme_text,
        "github_html_fallback",
        archive_info=archive_info,
    )


def _parse_github_repo(
    path: Path,
    source_dir: Path,
    source: Dict[str, Any],
    caps: Dict[str, bool],
) -> Dict[str, Any]:
    repo_data = json.loads(path.read_text(encoding="utf-8", errors="replace"))
    full_name = str(repo_data.get("full_name") or path.stem)
    desc = str(repo_data.get("description") or "").strip()
    topics = repo_data.get("topics") or []
    top_contents = repo_data.get("top_contents") or []
    entry_previews = repo_data.get("entry_previews") or []
    readme_path = source_dir / "README.md"
    readme_text = _read_text_best_effort(readme_path, limit_chars=TEXT_PREVIEW_LIMIT + 1) if readme_path.exists() else ""
    warnings: List[str] = []
    if len(readme_text) > TEXT_PREVIEW_LIMIT:
        readme_text = readme_text[:TEXT_PREVIEW_LIMIT]
        warnings.append(f"README 超过 {TEXT_PREVIEW_LIMIT} 字符，结果仅保留前段内容")
    if not readme_text.strip():
        if entry_previews:
            warnings.append("仓库 README 缺失，已提取关键入口文件预览")
        else:
            warnings.append("未获取到仓库 README 正文")

    repo_archive = repo_data.get("repo_archive") if isinstance(repo_data.get("repo_archive"), dict) else None
    metadata = {
        "仓库": full_name,
        "简介": desc or None,
        "主语言": repo_data.get("language"),
        "Stars": repo_data.get("stargazers_count"),
        "Forks": repo_data.get("forks_count"),
        "默认分支": repo_data.get("default_branch"),
        "协议": repo_data.get("license"),
        "Topics": ", ".join(str(t) for t in topics[:12]) if topics else None,
        "官网": repo_data.get("homepage"),
        "最近更新": repo_data.get("pushed_at"),
        "来源模式": "GitHub HTML 回退" if repo_data.get("source_mode") == "github_html_fallback" else None,
        "源码包": repo_archive.get("path") if repo_archive else None,
        "源码包大小": f"{repo_archive.get('sizeBytes')} 字节" if repo_archive and repo_archive.get("sizeBytes") is not None else None,
        "源码文件数": repo_archive.get("fileCount") if repo_archive else None,
        "链接": repo_data.get("html_url") or source.get("url"),
    }

    body_parts: List[str] = []
    if desc:
        body_parts.append(f"### 项目简介\n{desc}")
    if top_contents:
        tree_lines = [
            f"- {item.get('name')}{'/' if item.get('type') == 'dir' else ''}"
            for item in top_contents[:40]
        ]
        body_parts.append("### 顶层目录结构\n" + "\n".join(tree_lines))
    if repo_archive and isinstance(repo_archive.get("sampleFiles"), list) and repo_archive["sampleFiles"]:
        sample_lines = [f"- `{str(p)}`" for p in repo_archive["sampleFiles"][:60]]
        body_parts.append("### 已下载源码包文件清单\n" + "\n".join(sample_lines))
    if readme_text.strip():
        body_parts.append("### README 内容\n" + readme_text.strip())
    elif entry_previews:
        preview_blocks: List[str] = []
        for item in entry_previews[:2]:
            if isinstance(item, dict) and item.get("name") and item.get("content"):
                preview_blocks.append(f"#### {item['name']}\n```\n{str(item['content']).strip()}\n```")
        if preview_blocks:
            body_parts.append("### 关键入口文件预览\n" + "\n\n".join(preview_blocks))

    markdown = _render_markdown(
        "github_repo",
        full_name,
        source,
        metadata,
        "\n\n".join(body_parts),
        warnings,
        caps,
    )
    return {
        "title": full_name,
        "markdown": markdown,
        "metadata": metadata,
        "warnings": warnings,
        "capabilities": caps,
        "sourceType": "github_repo",
        "extra": {"githubRepo": repo_data},
    }


async def _download_url(
    url: str,
    source_dir: Path,
    caps: Dict[str, bool],
    download_repo: bool = False,
) -> Dict[str, Any]:
    parsed = _safe_url_or_error(url)
    host = (parsed.hostname or "").lower()
    is_video_site = any(host == vh or host.endswith("." + vh) for vh in VIDEO_PLATFORM_HOSTS)
    is_manifest = parsed.path.lower().endswith(".m3u8")

    if _extract_github_repo(url):
        gh_out = await _try_download_github_repo(url, source_dir, download_repo=download_repo)
        if gh_out is not None:
            return gh_out

    if (is_video_site or is_manifest) and caps.get("yt_dlp"):
        out_tpl = str(source_dir / "video_%(id)s.%(ext)s")
        before_files = set(_find_files(source_dir))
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
        ]
        if YTDLP_COOKIES_FILE:
            if Path(YTDLP_COOKIES_FILE).exists():
                argv.extend(["--cookies", YTDLP_COOKIES_FILE])
        argv.extend(["--", url])
        try:
            proc = await asyncio.to_thread(_run_cmd, argv, 600)
        except subprocess.TimeoutExpired:
            raise ParseJobError("TIMEOUT", "yt-dlp 下载超时")
        except Exception as exc:
            raise ParseJobError("DOWNLOAD_FAILED", f"yt-dlp 启动失败: {exc}", retryable=True)
        if proc.returncode != 0:
            err = (proc.stderr or proc.stdout or "")[-600:]
            if _looks_like_auth_error(err):
                raise ParseJobError(
                    "DOWNLOAD_AUTH_REQUIRED",
                    "平台要求登录态/Cookie 或签名校验（可配置 YTDLP_COOKIES_FILE 后重试）: " + err,
                    retryable=True,
                )
            raise ParseJobError("DOWNLOAD_FAILED", f"yt-dlp 下载失败: {err}", retryable=True)

        files, _new_files, downloaded_bytes = _collect_new_download_files(source_dir, before_files)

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
                    "downloadedBytes": downloaded_bytes,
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
            "downloadedBytes": downloaded_bytes,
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
            "-frames:v",
            str(MAX_KEYFRAMES),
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
    if len(files) > MAX_KEYFRAMES:
        for extra in files[MAX_KEYFRAMES:]:
            try:
                extra.unlink(missing_ok=True)
            except Exception:
                pass
        files = files[:MAX_KEYFRAMES]
    return kf_dir, warnings


def _extract_audio_16k(ffmpeg_bin: str, media_path: Path, wav_path: Path) -> bool:
    try:
        proc = subprocess.run(
            [
                ffmpeg_bin,
                "-y",
                "-i",
                str(media_path),
                "-vn",
                "-ar",
                "16000",
                "-ac",
                "1",
                "-c:a",
                "pcm_s16le",
                str(wav_path),
            ],
            capture_output=True,
            text=True,
            timeout=180,
        )
        return proc.returncode == 0 and wav_path.exists()
    except Exception:
        return False


async def _maybe_asr(media_path: Optional[Path], job_dir: Path, caps: Dict[str, bool]) -> tuple[Optional[str], List[str]]:
    """对视频音轨或纯音频文件执行本地 ASR；ASR 未配置时返回空并交给调用方如实降级。"""
    if not media_path or not media_path.exists():
        return None, []
    if not caps.get("asr"):
        return None, []
    ffmpeg_bin = _resolve_executable("ffmpeg")
    if not ffmpeg_bin:
        return None, ["ffmpeg 不可用，无法提取音频音轨"]
    wav_path = job_dir / "audio_16k.wav"
    try:
        ok = await asyncio.to_thread(_extract_audio_16k, ffmpeg_bin, media_path, wav_path)
        if not ok or not wav_path.exists():
            return None, ["ffmpeg 音轨提取失败，跳过本地 ASR"]
        from .media_cli import _invoke_sensevoice_cli

        out = await asyncio.to_thread(_invoke_sensevoice_cli, wav_path)
        lines = out.get("lines") or []
        return "\n".join(lines), []
    except Exception as exc:
        return None, [f"本地 ASR 转写失败: {str(exc)[:200]}"]
    finally:
        try:
            wav_path.unlink(missing_ok=True)
        except Exception:
            pass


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
    subtitle_parts: List[Dict[str, Any]] = []
    for sub in chosen_subs:
        cues = _parse_subtitle_cues(sub)
        if cues:
            subtitle_parts.append(
                {
                    "file": sub.name,
                    "cues": cues,
                    "text": _plain_text_from_cues(cues),
                    "timedText": _timed_text_from_cues(cues),
                }
            )
    if subtitles and not subtitle_parts:
        warnings.append("检测到字幕文件但未能解析出带时间戳的段落")
    subtitle_text = "\n\n".join(x["text"] for x in subtitle_parts)
    timed_text = "\n\n".join(x["timedText"] for x in subtitle_parts)

    asr_text, asr_warnings = await _maybe_asr(media, job_dir, caps)
    warnings.extend(asr_warnings)
    if not caps.get("asr"):
        warnings.append("ASR 未配置：视频内容基于平台字幕、元信息与关键帧解析")
    full_text = subtitle_text
    if asr_text and asr_text.strip():
        full_text = (full_text + "\n\n[ASR 转写]\n" + asr_text).strip()
    if not full_text.strip() and not timed_text.strip():
        warnings.append("未获取到字幕或可用的 ASR 转写，视频内容初步分析将受限于元信息/关键帧")

    keyframes_dir, kf_warnings = await asyncio.to_thread(
        _extract_keyframes, media, job_dir, caps
    )
    warnings.extend(kf_warnings)

    transcript_path = job_dir / "transcript.json"
    transcript_path.write_text(
        json.dumps(
            {
                "source": source.get("url") or source.get("vaultPath"),
                "title": title,
                "subtitles": subtitle_parts,
                "fullText": full_text,
                "timedText": timed_text,
                "asrMode": "config_cli" if (asr_text and caps.get("asr")) else "none",
                "asr": {
                    "text": asr_text or "",
                    "mode": "config_cli" if (asr_text and caps.get("asr")) else "none",
                },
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
        "字幕段落数": sum(len(x["cues"]) for x in subtitle_parts) or None,
        "关键帧目录": str(keyframes_dir.relative_to(job_dir)).replace("\\", "/") if keyframes_dir else None,
        "文件大小(字节)": media.stat().st_size if media else None,
    }
    body_parts: List[str] = []
    if info.get("description"):
        body_parts.append("### 简介\n" + str(info["description"])[:4000])
    if timed_text.strip():
        body_parts.append("### 字幕文本（带时间戳）\n" + timed_text[:TEXT_PREVIEW_LIMIT])
    elif full_text.strip():
        body_parts.append("### 转写/字幕文本\n" + full_text[:TEXT_PREVIEW_LIMIT])
    if asr_text and asr_text.strip() and timed_text.strip():
        body_parts.append("### 本地 ASR 转写\n" + asr_text[:TEXT_PREVIEW_LIMIT])
    if not timed_text.strip() and not full_text.strip() and keyframes_dir:
        kf_files = sorted(keyframes_dir.glob("*.jpg"))
        body_parts.append(
            "### 关键帧\n" + "\n".join(f"- {p.name}" for p in kf_files[:MAX_KEYFRAMES])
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
    is_html = "html" in content_type.lower() or path.suffix.lower() in {".html", ".htm"}
    title = path.stem
    warnings: List[str] = []
    if is_html:
        kind = "html"
        raw_html = _read_text_best_effort(path, limit_chars=HTML_RAW_READ_LIMIT)
        html_title, text = _strip_html(raw_html)
        title = html_title or title
        if len(text) > TEXT_PREVIEW_LIMIT:
            body = text[:TEXT_PREVIEW_LIMIT]
            warnings.append(f"网页正文超过 {TEXT_PREVIEW_LIMIT} 字符，结果仅保留前段内容")
        else:
            body = text
    else:
        raw = _read_text_best_effort(path, limit_chars=TEXT_PREVIEW_LIMIT + 1)
        kind = path.suffix.lower().lstrip(".") if path.suffix.lower() in {".json", ".csv", ".xml", ".yaml", ".yml"} else "text"
        if len(raw) > TEXT_PREVIEW_LIMIT:
            body = raw[:TEXT_PREVIEW_LIMIT]
            warnings.append(f"文本超过 {TEXT_PREVIEW_LIMIT} 字符，结果仅保留前段内容")
        else:
            body = raw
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


async def _parse_document(
    path: Path,
    content_type: str,
    source: Dict[str, Any],
    caps: Dict[str, bool],
) -> Dict[str, Any]:
    warnings: List[str] = []
    try:
        kind, full_text = await asyncio.to_thread(extract_document_text, path)
    except Exception as exc:
        raise ParseJobError("PARSE_FAILED", f"文档解析失败: {str(exc)[:200]}", retryable=False)
    if not full_text.strip():
        warnings.append("未提取到可读文本（可能为扫描件、加密文档或复杂字体编码）")
    if len(full_text) >= TEXT_PREVIEW_LIMIT:
        warnings.append(f"文档超过 {TEXT_PREVIEW_LIMIT} 字符，结果仅保留前段内容")
    title = path.stem
    metadata = {
        "标题": title,
        "文件": path.name,
        "类型": content_type or kind,
        "大小(字节)": path.stat().st_size,
        "链接": source.get("url"),
    }
    body = full_text[:TEXT_PREVIEW_LIMIT]
    markdown = _render_markdown(kind, title, source, metadata, body, warnings, caps)
    return {
        "title": title,
        "markdown": markdown,
        "metadata": metadata,
        "warnings": warnings,
        "capabilities": caps,
        "sourceType": kind,
        "extra": {"document": {"format": kind, "charCount": len(full_text)}},
    }


async def _ocr_with_umi(path: Path) -> Dict[str, Any]:
    if not _umi_ocr_available():
        raise ParseJobError(
            "PARSER_UNAVAILABLE",
            f"Umi-OCR 服务不可达（{UMI_OCR_URL}）",
            retryable=True,
        )
    raw_b64 = base64.b64encode(path.read_bytes()).decode("ascii")
    payload = {
        "base64": raw_b64,
        "options": {"data.format": "dict", "tbpu.parser": "multi_para"},
    }
    async with http_client_scope(timeout=60.0, trust_env=False) as client:
        resp = await client.post(UMI_OCR_URL, json=payload)
        resp.raise_for_status()
        body = resp.json()
    code = body.get("code")
    if code == 101:
        return {"engine": "umi-ocr", "code": code, "text": "", "lines": []}
    if code != 100:
        raise RuntimeError(f"Umi-OCR 返回错误码 {code}: {str(body.get('data'))[:200]}")
    data = body.get("data")
    lines: List[Dict[str, Any]] = []
    text_parts: List[str] = []
    if isinstance(data, list):
        for item in data:
            if not isinstance(item, dict):
                continue
            text = str(item.get("text") or "")
            if not text:
                continue
            end = str(item.get("end") or "")
            lines.append({"text": text, "score": item.get("score"), "end": end})
            text_parts.append(text)
            if end:
                text_parts.append(end)
    elif isinstance(data, str):
        text_parts.append(data)
        lines = [{"text": ln.strip()} for ln in data.splitlines() if ln.strip()]
    return {
        "engine": "umi-ocr",
        "code": code,
        "text": "".join(text_parts).strip(),
        "lines": lines,
        "time": body.get("time"),
    }


def _ocr_with_tesseract(path: Path) -> Dict[str, Any]:
    exe = _resolve_executable("tesseract")
    if not exe:
        raise ParseJobError("PARSER_UNAVAILABLE", "未安装 Tesseract OCR", retryable=True)
    proc = subprocess.run(
        [exe, str(path), "stdout", "-l", "chi_sim+eng"],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=120,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"Tesseract 识别失败: {(proc.stderr or '')[-200:]}")
    text = (proc.stdout or "").strip()
    lines = [{"text": ln.strip()} for ln in text.splitlines() if ln.strip()]
    return {"engine": "tesseract", "code": 100, "text": text, "lines": lines}


async def _parse_image(
    path: Path,
    content_type: str,
    source: Dict[str, Any],
    caps: Dict[str, bool],
) -> Dict[str, Any]:
    title = path.stem
    warnings: List[str] = []
    ocr_data: Optional[Dict[str, Any]] = None
    if caps.get("umi_ocr") or _umi_ocr_available():
        try:
            ocr_data = await _ocr_with_umi(path)
        except Exception as exc:
            warnings.append(f"Umi-OCR 识别失败: {str(exc)[:200]}")
    ocr_text = str(ocr_data.get("text") or "").strip() if ocr_data else ""
    if not ocr_text and _resolve_executable("tesseract"):
        try:
            ocr_data = await asyncio.to_thread(_ocr_with_tesseract, path)
            ocr_text = str(ocr_data.get("text") or "").strip()
        except Exception as exc:
            warnings.append(f"Tesseract OCR 失败: {str(exc)[:200]}")
    if not ocr_text:
        if ocr_data and ocr_data.get("code") == 101:
            warnings.append("OCR 未识别到可提取文字")
        elif not caps.get("ocr"):
            warnings.append("未配置 OCR 引擎（Umi-OCR/Tesseract），仅提取图片基础元信息")
        else:
            warnings.append("OCR 引擎不可用或调用失败，仅提取图片基础元信息")
        body = "（当前仅提取基础元信息）"
    else:
        body = "### OCR 识别文本\n" + ocr_text[:TEXT_PREVIEW_LIMIT]
    metadata = {
        "标题": title,
        "文件": path.name,
        "类型": content_type or "image",
        "大小(字节)": path.stat().st_size,
        "链接": source.get("url"),
        "OCR引擎": ocr_data.get("engine") if ocr_text else None,
    }
    markdown = _render_markdown("image", title, source, metadata, body, warnings, caps)
    return {
        "title": title,
        "markdown": markdown,
        "metadata": metadata,
        "warnings": warnings,
        "capabilities": caps,
        "sourceType": "image",
        "extra": {"ocr": ocr_data} if ocr_data else {},
    }


async def _parse_audio(
    job_dir: Path,
    path: Path,
    content_type: str,
    source: Dict[str, Any],
    caps: Dict[str, bool],
) -> Dict[str, Any]:
    title = path.stem
    warnings: List[str] = []
    asr_text, asr_warnings = await _maybe_asr(path, job_dir, caps)
    warnings.extend(asr_warnings)
    if not asr_text:
        if not caps.get("asr"):
            warnings.append("ASR 未配置：当前仅提取音频基础元信息；配置 ASR 后可转写音频内容")
        elif not any("ASR" in w or "转写" in w for w in warnings):
            warnings.append("音频转写未产出文本，当前仅提取基础元信息")
    full_text = asr_text or ""
    transcript_path = job_dir / "transcript.json"
    transcript_path.write_text(
        json.dumps(
            {
                "source": source.get("url") or source.get("vaultPath"),
                "title": title,
                "subtitles": [],
                "fullText": full_text,
                "timedText": "",
                "asr": {
                    "text": full_text,
                    "mode": "config_cli" if (asr_text and caps.get("asr")) else "none",
                },
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    metadata = {
        "标题": title,
        "文件": path.name,
        "类型": content_type or "audio",
        "大小(字节)": path.stat().st_size,
        "链接": source.get("url"),
    }
    body = ("### 本地 ASR 转写\n" + full_text[:TEXT_PREVIEW_LIMIT]) if full_text else "（当前仅提取基础元信息）"
    markdown = _render_markdown("audio", title, source, metadata, body, warnings, caps)
    return {
        "title": title,
        "markdown": markdown,
        "metadata": metadata,
        "warnings": warnings,
        "capabilities": caps,
        "sourceType": "audio",
        "transcriptPath": str(transcript_path.relative_to(VAULT_ROOT.resolve())).replace("\\", "/"),
        "extra": {
            "asr": {
                "text": full_text,
                "mode": "config_cli" if (asr_text and caps.get("asr")) else "none",
            }
        },
    }


async def _execute_content_parse_job_impl(job_id: str, task_id: str, params: Dict[str, Any]) -> Dict[str, Any]:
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

        requested_action = params.get("requestedAction") or []
        download_repo = bool(
            params.get("downloadRepo")
            or (isinstance(requested_action, list) and "download_repo" in requested_action)
        )
        ctype = str(source.get("mimeType") or "")
        media_path: Optional[Path] = None
        download_meta: Dict[str, Any] = {}
        if source.get("type") == "url":
            url = str(source.get("url") or "").strip()
            if not url:
                raise ParseJobError("INVALID_SOURCE", "缺少 URL")
            await _report(
                job_id,
                "running",
                15,
                "正在下载仓库元信息与源码压缩包..." if download_repo else "正在下载链接内容...",
            )
            download_meta = await _download_url(url, source_dir, caps, download_repo=download_repo)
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
        if download_meta.get("downloadMode") in ("github_api", "github_html_fallback") and media_path:
            parsed = _parse_github_repo(media_path, source_dir, source, caps)
        elif kind == "video":
            parsed = await _parse_video(job_id, job_dir, source_dir, media_path, source, kind, caps)
        elif kind in ("html", "text", "json", "csv", "xml", "yaml", "yml"):
            if not media_path:
                raise ParseJobError("PARSE_FAILED", "文本类来源缺少可读取文件")
            parsed = await _parse_text_or_html(media_path, ctype, source, caps)
        elif kind in ("pdf", "docx", "xlsx"):
            if not media_path:
                raise ParseJobError("PARSE_FAILED", "文档来源缺少可读取文件")
            parsed = await _parse_document(media_path, ctype, source, caps)
        elif kind == "image":
            if not media_path:
                raise ParseJobError("PARSE_FAILED", "图片来源缺少可读取文件")
            parsed = await _parse_image(media_path, ctype, source, caps)
        elif kind == "audio":
            if not media_path:
                raise ParseJobError("PARSE_FAILED", "音频来源缺少可读取文件")
            parsed = await _parse_audio(job_dir, media_path, ctype, source, caps)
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
            "repoArchivePath": download_meta.get("repoArchivePath"),
            "repoArchiveBytes": download_meta.get("repoArchiveBytes"),
            "repoArchiveFileCount": download_meta.get("repoArchiveFileCount"),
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
        if isinstance(parsed.get("extra"), dict):
            result_json.update(parsed["extra"])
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


async def execute_content_parse_job(job_id: str, task_id: str, params: Dict[str, Any]) -> Dict[str, Any]:
    """content.parse 入口：用全局信号量限制同时在跑的解析任务数。"""
    async with _get_parse_semaphore():
        return await _execute_content_parse_job_impl(job_id, task_id, params)
