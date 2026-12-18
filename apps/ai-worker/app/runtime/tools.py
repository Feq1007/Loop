import asyncio
import html
import ipaddress
import json
import mimetypes
import re
import shutil
import socket
import subprocess
import time
import urllib.parse
import uuid
from pathlib import Path
from typing import Any, Awaitable, Callable, Dict, List, Optional, Tuple
import httpx

from ..config import RUNTIME_FETCH_ALLOWLIST, VAULT_ROOT
from ..mcp_client import WorkbenchMcpClient

VIDEO_PLATFORM_HOSTS = (
    "youtube.com",
    "youtu.be",
    "bilibili.com",
    "b23.tv",
    "vimeo.com",
    "douyin.com",
    "tiktok.com",
    "twitch.tv",
)

MAX_DOWNLOAD_BYTES = 50 * 1024 * 1024  # 50 MB for direct HTTP downloads
MAX_REDIRECTS = 5

# 追踪每个 run 正在执行的子进程，收到 cancel 中断信号时可立即终止
_ACTIVE_PROCS: Dict[str, List[asyncio.subprocess.Process]] = {}


def register_active_proc(run_id: str, proc: asyncio.subprocess.Process) -> None:
    _ACTIVE_PROCS.setdefault(run_id, []).append(proc)


def unregister_active_proc(run_id: str, proc: asyncio.subprocess.Process) -> None:
    lst = _ACTIVE_PROCS.get(run_id)
    if lst and proc in lst:
        lst.remove(proc)


def kill_active_procs(run_id: str) -> int:
    procs = list(_ACTIVE_PROCS.get(run_id) or [])
    killed = 0
    for p in procs:
        try:
            if p.returncode is None:
                p.kill()
                killed += 1
        except Exception:
            pass
    _ACTIVE_PROCS.pop(run_id, None)
    return killed


def encode_fn_name(tool_name: str) -> str:
    return re.sub(r"[^a-zA-Z0-9_-]", "__", tool_name)[:64]


def _sanitize_filename(name: str, fallback: str = "download.bin") -> str:
    cleaned = re.sub(r'[\\/:*?"<>|\r\n]+', "_", (name or "").strip()).strip(". ")
    if not cleaned:
        return fallback
    return cleaned[:96]


def _is_inside(base: Path, target: Path) -> bool:
    try:
        target.resolve().relative_to(base.resolve())
        return True
    except ValueError:
        return False


def _is_blocked_network(ip: ipaddress._BaseAddress) -> bool:
    """SSRF 防护：拦截回环/内网/链路本地/保留/组播地址。

    例外：198.18.0.0/15 是常见的本地 TUN/Clash fake-IP 段（仅 DNS 映射用，
    并非内网地址）。放行该段可以让配置了 fake-IP 的本机代理网络正常访问公网 URL。
    """
    if isinstance(ip, ipaddress.IPv4Address):
        if ip in ipaddress.ip_network("198.18.0.0/15"):
            return False
    return bool(
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_reserved
        or ip.is_multicast
    )


def _assert_safe_url(url: str) -> urllib.parse.ParseResult:
    parsed = urllib.parse.urlparse(url.strip())
    if parsed.scheme not in ("http", "https"):
        raise ValueError(f"UNSUPPORTED_URL_SCHEME: {parsed.scheme}")
    host = (parsed.hostname or "").strip().lower()
    if not host:
        raise ValueError("INVALID_URL_HOST")

    if host in RUNTIME_FETCH_ALLOWLIST:
        return parsed

    if host in ("localhost", "localhost.localdomain", "metadata.google.internal"):
        raise ValueError(f"SSRF_BLOCKED_HOST: {host}")

    try:
        ip = ipaddress.ip_address(host)
        if _is_blocked_network(ip):
            raise ValueError(f"SSRF_BLOCKED_IP: {host}")
        return parsed
    except ValueError as e:
        if "SSRF_BLOCKED" in str(e):
            raise

    try:
        infos = socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == "https" else 80))
        for info in infos:
            addr_str = info[4][0]
            ip = ipaddress.ip_address(addr_str)
            if _is_blocked_network(ip):
                raise ValueError(f"SSRF_BLOCKED_RESOLVED_IP: {host} -> {addr_str}")
    except socket.gaierror:
        # 让后续 httpx 抛出清晰网络错误
        pass
    return parsed


async def _get_with_safe_redirects(
    client: httpx.AsyncClient,
    url: str,
    *,
    headers: Optional[Dict[str, str]] = None,
    params: Optional[Dict[str, Any]] = None,
) -> httpx.Response:
    """
    关闭 httpx 自动重定向后手动逐跳跟随（最多 5 跳），每跳先做 SSRF 校验；
    绝不在未校验目标前连接下一跳。
    """
    current = url
    for hop in range(MAX_REDIRECTS + 1):
        _assert_safe_url(current)
        resp = await client.get(current, headers=headers, params=params if hop == 0 else None)
        _assert_safe_url(str(resp.url))
        if not resp.is_redirect:
            return resp
        if hop >= MAX_REDIRECTS:
            raise ValueError("TOO_MANY_REDIRECTS")
        location = resp.headers.get("location")
        if not location:
            return resp
        current = urllib.parse.urljoin(str(resp.url), location)
    raise ValueError("TOO_MANY_REDIRECTS")


def _strip_html(raw_html: str) -> Tuple[str, str]:
    title_match = re.search(r"<title[^>]*>([\s\S]*?)</title>", raw_html, re.IGNORECASE)
    title = html.unescape(re.sub(r"\s+", " ", title_match.group(1)).strip()) if title_match else ""
    body = re.sub(r"<(script|style|noscript|svg)[^>]*>[\s\S]*?</\1>", " ", raw_html, flags=re.IGNORECASE)
    body = re.sub(r"<(br|p|div|li|h[1-6]|tr)[^>]*>", "\n", body, flags=re.IGNORECASE)
    body = re.sub(r"<[^>]+>", " ", body)
    body = html.unescape(body)
    lines = [re.sub(r"[ \t]+", " ", ln).strip() for ln in body.splitlines()]
    text = "\n".join(ln for ln in lines if ln)
    return title, text


def _chunk_text(text: str, chunk_size: int = 1000, max_chunks: int = 10) -> List[Dict[str, str]]:
    clean = text.strip()
    if not clean:
        return []
    chunks: List[Dict[str, str]] = []
    idx = 0
    pos = 0
    while pos < len(clean) and idx < max_chunks:
        part = clean[pos : pos + chunk_size].strip()
        if part:
            chunks.append({"locator": f"chunk_{idx + 1}", "content": part})
            idx += 1
        pos += chunk_size
    return chunks


class RuntimeToolExecutor:
    """
    统一工具池执行器：
    整合三类工具为标准 OpenAI Function Calling 契约：
    1) 本机真实执行工具（URL 抓取/下载、yt-dlp、Vault 文件 I/O、沙箱代码读写与测试、团队委派）
    2) TS Core Workbench MCP 工具（任务/记忆/知识/排期/审批/产物）
    3) 用户显式声明的自定义工具（仅 http_webhook；shell_template 在 Phase 0 已禁用）
    """

    def __init__(
        self,
        mcp: WorkbenchMcpClient,
        overview: Dict[str, Any],
        agent: Dict[str, Any],
        run_id: str,
        task_id: Optional[str],
        task_vault_path: str,
        delegate_fn: Optional[Callable[[str, str], Awaitable[Dict[str, Any]]]] = None,
        allowed_delegates: Optional[List[str]] = None,
        allowed_tools: Optional[List[str]] = None,
    ) -> None:
        self.mcp = mcp
        self.overview = overview
        self.agent = agent
        self.run_id = run_id
        self.task_id = task_id
        self.task_vault_path = task_vault_path
        self.delegate_fn = delegate_fn
        self.allowed_delegates = list(allowed_delegates or agent.get("canDelegateTo") or [])
        # TS Core 传入的 allowed_tools 白名单：None 表示旧调用方未约束；列表（含空列表）严格收窄。
        self.allowed_tools = list(allowed_tools) if allowed_tools is not None else None

        all_tools = overview.get("tools") or []
        self.tool_by_name: Dict[str, Dict[str, Any]] = {
            t["name"]: t for t in all_tools if t.get("enabled", True)
        }
        self.fn_to_real: Dict[str, str] = {}
        self.openai_tools: List[Dict[str, Any]] = []
        self._build_agent_toolset()

    def _build_agent_toolset(self) -> None:
        requested = list(self.agent.get("tools") or [])
        # 如果 Agent 配置了可委派子 Agent 或处于团队模式，确保 team.delegate / team.fanout 可用
        if self.allowed_delegates:
            if "team.delegate" not in requested:
                requested.append("team.delegate")
            if "team.fanout" not in requested:
                requested.append("team.fanout")
        # 如果 Agent 列表包含 "*" 或为空，则挂载全部已启用工具
        if not requested or "*" in requested:
            selected_names = list(self.tool_by_name.keys())
        else:
            selected_names = [n for n in requested if n in self.tool_by_name]
            # 注意：Phase 0 起不再把自定义工具自动挂载给 general_executor_agent。
            # 自定义工具只能由 Agent 显式声明，且 shell_template 永远不进入工具集。

        if self.allowed_tools is not None and "*" not in self.allowed_tools:
            allowed_set = set(self.allowed_tools)
            selected_names = [n for n in selected_names if n in allowed_set]

        for name in selected_names:
            tdef = self.tool_by_name[name]
            if tdef.get("source") == "custom" and tdef.get("toolType") == "shell_template":
                continue
            fn_name = encode_fn_name(name)
            self.fn_to_real[fn_name] = name
            schema = tdef.get("schema") or {"type": "object", "properties": {}}
            self.openai_tools.append(
                {
                    "type": "function",
                    "function": {
                        "name": fn_name,
                        "description": f"[{tdef.get('riskLevel', 'R0')}] {tdef.get('description', name)}",
                        "parameters": schema,
                    },
                }
            )

    def resolve_real_name(self, fn_name: str) -> str:
        return self.fn_to_real.get(fn_name, fn_name)

    def get_tool_def(self, real_name: str) -> Optional[Dict[str, Any]]:
        return self.tool_by_name.get(real_name)

    def requires_approval(self, real_name: str) -> Tuple[bool, str]:
        tdef = self.tool_by_name.get(real_name) or {}
        risk = str(tdef.get("riskLevel") or "R0")
        interrupt_list = set(self.agent.get("interruptBefore") or [])
        if real_name in interrupt_list:
            return True, risk if risk in ("R2", "R3") else "R2"
        if risk in ("R2", "R3") and real_name != "workbench.approvals.submit_proposal":
            return True, risk
        return False, risk

    def _base_vault_dir(self) -> Path:
        if self.task_vault_path:
            p = (VAULT_ROOT / self.task_vault_path).resolve()
        else:
            p = (VAULT_ROOT / "09_其他" / "_runtime_workspace").resolve()
        if not _is_inside(VAULT_ROOT, p) and p != VAULT_ROOT.resolve():
            raise ValueError("VAULT_PATH_ESCAPE_BLOCKED")
        p.mkdir(parents=True, exist_ok=True)
        return p

    def _resolve_vault_target(self, rel_path: str) -> Path:
        raw = (rel_path or "").strip().lstrip("/\\")
        if not raw:
            raise ValueError("EMPTY_REL_PATH")
        base = self._base_vault_dir()
        # 若调用方传入了已含 task_vault_path 前缀的路径，从 VAULT_ROOT 解析；否则从任务目录解析
        if self.task_vault_path and raw.replace("\\", "/").startswith(self.task_vault_path.replace("\\", "/") + "/"):
            target = (VAULT_ROOT / raw).resolve()
        else:
            target = (base / raw).resolve()
        if not _is_inside(base, target):
            raise ValueError(f"PATH_TRAVERSAL_BLOCKED: {rel_path}")
        return target

    def _sandbox_dir(self) -> Path:
        base = self._base_vault_dir()
        sb = (base / "sandbox_worktree").resolve()
        if not _is_inside(base, sb):
            raise ValueError("SANDBOX_PATH_BLOCKED")
        if not sb.exists():
            raise ValueError("SANDBOX_NOT_PREPARED: call workbench.dev.prepare_sandbox first")
        return sb

    async def execute(self, real_name: str, args: Dict[str, Any]) -> Dict[str, Any]:
        tdef = self.tool_by_name.get(real_name)
        if not tdef:
            raise ValueError(f"TOOL_NOT_AVAILABLE: {real_name}")

        source = tdef.get("source")
        if source == "builtin_worker":
            return await self._exec_builtin(real_name, args)
        if source == "custom":
            return await self._exec_custom(tdef, args)
        return await self._exec_mcp(real_name, args)

    async def _exec_mcp(self, name: str, args: Dict[str, Any]) -> Dict[str, Any]:
        payload = dict(args or {})
        # 自动补全当前上下文 taskId，避免 LLM 漏传
        if self.task_id and "taskId" not in payload:
            schema_props = (self.tool_by_name.get(name, {}).get("schema") or {}).get("properties") or {}
            if "taskId" in schema_props:
                payload["taskId"] = self.task_id
        if name == "workbench.approvals.submit_proposal" and "workerThreadId" not in payload:
            payload["workerThreadId"] = f"rt_{self.run_id}"
        res = await self.mcp.call_tool(name, payload)
        return {"ok": True, "tool": name, "data": res}

    async def _exec_builtin(self, name: str, args: Dict[str, Any]) -> Dict[str, Any]:
        if name == "net.fetch_url":
            return await self._tool_fetch_url(args)
        if name == "net.download_url":
            return await self._tool_download_url(args)
        if name == "net.web_search":
            return await self._tool_web_search(args)
        if name == "vault.list_files":
            return self._tool_vault_list(args)
        if name == "vault.read_file":
            return self._tool_vault_read(args)
        if name == "vault.write_file":
            return await self._tool_vault_write(args)
        if name == "media.video_breakdown":
            return await self._tool_media_breakdown(args)
        if name == "code.sandbox_list":
            return self._tool_sandbox_list()
        if name == "code.sandbox_read":
            return self._tool_sandbox_read(args)
        if name == "code.sandbox_write":
            return self._tool_sandbox_write(args)
        if name == "code.sandbox_run_test":
            return await self._tool_sandbox_run_test(args)
        if name == "team.delegate":
            return await self._tool_team_delegate(args)
        if name == "team.fanout":
            return await self._tool_team_fanout(args)
        raise ValueError(f"UNKNOWN_BUILTIN_TOOL: {name}")

    async def _tool_fetch_url(self, args: Dict[str, Any]) -> Dict[str, Any]:
        url = str(args.get("url") or "").strip()
        max_chars = int(args.get("maxChars") or 8000)
        parsed = _assert_safe_url(url)
        use_proxy = (parsed.hostname or "").lower() not in RUNTIME_FETCH_ALLOWLIST
        async with httpx.AsyncClient(
            timeout=20.0,
            follow_redirects=False,
            trust_env=use_proxy,
            headers={"User-Agent": "WorkPlatformAI-v3-Runtime/3.6"},
        ) as client:
            resp = await _get_with_safe_redirects(client, url)
            resp.raise_for_status()
            ctype = resp.headers.get("content-type", "")
            raw_text = resp.text
            if "html" in ctype.lower() or "<html" in raw_text[:400].lower():
                title, text = _strip_html(raw_text)
            else:
                title, text = Path(parsed.path).name or str(resp.url), raw_text
            return {
                "ok": True,
                "url": str(resp.url),
                "statusCode": resp.status_code,
                "contentType": ctype,
                "title": title[:200],
                "text": text[:max_chars],
                "totalChars": len(text),
            }

    async def _tool_download_url(self, args: Dict[str, Any]) -> Dict[str, Any]:
        url = str(args.get("url") or "").strip()
        sub_dir = _sanitize_filename(str(args.get("subDir") or "downloads"), "downloads")
        custom_name = args.get("fileName")
        register_art = args.get("registerArtifact", True)
        index_kb = args.get("indexKnowledge", True)

        parsed = _assert_safe_url(url)
        host = (parsed.hostname or "").lower()
        base_dir = self._base_vault_dir()
        target_dir = (base_dir / sub_dir).resolve()
        if not _is_inside(base_dir, target_dir):
            raise ValueError("PATH_TRAVERSAL_BLOCKED")
        target_dir.mkdir(parents=True, exist_ok=True)

        is_video_site = any(host == vh or host.endswith("." + vh) for vh in VIDEO_PLATFORM_HOSTS)
        downloaded_path: Optional[Path] = None
        download_mode = "http_stream"
        content_type = ""
        extracted_title = ""

        # 路径 A：视频站点优先调用 yt-dlp
        if is_video_site and shutil.which("yt-dlp"):
            download_mode = "yt-dlp"
            out_tpl = str(target_dir / "dl_%(id)s.%(ext)s")
            before_files = set(target_dir.glob("*"))
            proc = await asyncio.create_subprocess_exec(
                "yt-dlp",
                "-f",
                "mp4/best",
                "--max-filesize",
                "300M",
                "-o",
                out_tpl,
                "--",
                url,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            register_active_proc(self.run_id, proc)
            try:
                stdout_b, stderr_b = await asyncio.wait_for(proc.communicate(), timeout=180)
            finally:
                unregister_active_proc(self.run_id, proc)
            if proc.returncode != 0:
                err_txt = (stderr_b or stdout_b).decode("utf-8", errors="replace")[:400]
                raise RuntimeError(f"yt-dlp failed ({proc.returncode}): {err_txt}")
            after_files = [p for p in target_dir.glob("*") if p.is_file() and p not in before_files]
            if after_files:
                downloaded_path = max(after_files, key=lambda p: p.stat().st_mtime)
                content_type = mimetypes.guess_type(downloaded_path.name)[0] or "video/mp4"
                extracted_title = downloaded_path.stem

        # 路径 B：通用 HTTP 流式下载（文档 / PDF / HTML / 图片 / Markdown / JSON 等）
        if downloaded_path is None:
            use_proxy = host not in RUNTIME_FETCH_ALLOWLIST
            async with httpx.AsyncClient(
                timeout=60.0,
                follow_redirects=False,
                trust_env=use_proxy,
                headers={"User-Agent": "WorkPlatformAI-v3-Runtime/3.6"},
            ) as client:
                current_url = url
                for hop in range(MAX_REDIRECTS + 1):
                    _assert_safe_url(current_url)
                    async with client.stream("GET", current_url) as resp:
                        _assert_safe_url(str(resp.url))
                        if resp.is_redirect:
                            if hop >= MAX_REDIRECTS:
                                raise ValueError("TOO_MANY_REDIRECTS")
                            location = resp.headers.get("location")
                            if not location:
                                raise ValueError("REDIRECT_WITHOUT_LOCATION")
                            current_url = urllib.parse.urljoin(str(resp.url), location)
                            continue
                        resp.raise_for_status()
                        content_type = resp.headers.get("content-type", "application/octet-stream").split(";")[0].strip()

                        # 推断安全文件名
                        inferred = ""
                        cd = resp.headers.get("content-disposition", "")
                        m_cd = re.search(r'filename="?([^";]+)"?', cd, re.IGNORECASE)
                        if custom_name:
                            inferred = str(custom_name)
                        elif m_cd:
                            inferred = m_cd.group(1)
                        else:
                            url_base = Path(urllib.parse.unquote(urllib.parse.urlparse(str(resp.url)).path)).name
                            inferred = url_base or f"dl_{uuid.uuid4().hex[:8]}"

                        ext = Path(inferred).suffix
                        if not ext:
                            guessed = mimetypes.guess_extension(content_type) or (".html" if "html" in content_type else ".bin")
                            if guessed == ".jpe":
                                guessed = ".jpg"
                            inferred = f"{inferred}{guessed}"

                        safe_name = _sanitize_filename(inferred, f"dl_{uuid.uuid4().hex[:8]}.bin")
                        out_file = (target_dir / safe_name).resolve()
                        if not _is_inside(base_dir, out_file):
                            raise ValueError("PATH_TRAVERSAL_BLOCKED")

                        total_bytes = 0
                        with out_file.open("wb") as fp:
                            async for chunk in resp.aiter_bytes(chunk_size=65536):
                                total_bytes += len(chunk)
                                if total_bytes > MAX_DOWNLOAD_BYTES:
                                    fp.close()
                                    out_file.unlink(missing_ok=True)
                                    raise ValueError(f"DOWNLOAD_TOO_LARGE: exceeds {MAX_DOWNLOAD_BYTES} bytes")
                                fp.write(chunk)
                        downloaded_path = out_file
                        extracted_title = out_file.stem
                        break
            if downloaded_path is None:
                raise ValueError("DOWNLOAD_FAILED_NO_FINAL_RESPONSE")

        rel_vault_path = str(downloaded_path.relative_to(VAULT_ROOT.resolve())).replace("\\", "/")
        size_bytes = downloaded_path.stat().st_size

        # 对可读文本/HTML 提取预览与自动写入 FTS5 知识库
        text_preview = ""
        knowledge_indexed = None
        is_text_like = (
            content_type.startswith("text/")
            or content_type in ("application/json", "application/xml", "application/javascript")
            or downloaded_path.suffix.lower() in (".md", ".txt", ".html", ".htm", ".json", ".csv")
        )
        if is_text_like and size_bytes <= 2 * 1024 * 1024:
            raw_content = downloaded_path.read_text(encoding="utf-8", errors="replace")
            if "html" in content_type or downloaded_path.suffix.lower() in (".html", ".htm"):
                html_title, clean_txt = _strip_html(raw_content)
                if html_title:
                    extracted_title = html_title
                text_preview = clean_txt[:2500]
            else:
                clean_txt = raw_content
                text_preview = clean_txt[:2500]

            if index_kb and clean_txt.strip():
                chunks = _chunk_text(clean_txt)
                if chunks:
                    try:
                        knowledge_indexed = await self.mcp.call_tool(
                            "workbench.knowledge.index_source",
                            {
                                "sourceType": "webpage" if "html" in content_type else "document",
                                "title": extracted_title or downloaded_path.name,
                                "url": url,
                                "vaultPath": rel_vault_path,
                                "linkedTaskId": self.task_id,
                                "chunks": chunks,
                            },
                        )
                    except Exception:
                        knowledge_indexed = None

        artifact_registered = None
        if register_art and self.task_id:
            art_type = "video" if content_type.startswith("video/") else ("image" if content_type.startswith("image/") else "download")
            try:
                artifact_registered = await self.mcp.call_tool(
                    "workbench.artifacts.register",
                    {
                        "taskId": self.task_id,
                        "artifactType": art_type,
                        "title": f"下载文件 · {extracted_title or downloaded_path.name}",
                        "vaultPath": rel_vault_path,
                        "mimeType": content_type,
                        "meta": {"sourceUrl": url, "downloadMode": download_mode, "sizeBytes": size_bytes},
                    },
                )
            except Exception:
                artifact_registered = None

        return {
            "ok": True,
            "url": url,
            "downloadMode": download_mode,
            "vaultPath": rel_vault_path,
            "fileName": downloaded_path.name,
            "contentType": content_type,
            "sizeBytes": size_bytes,
            "title": extracted_title,
            "artifactId": (artifact_registered or {}).get("id"),
            "knowledgeSourceId": ((knowledge_indexed or {}).get("source") or {}).get("id"),
            "textPreview": text_preview[:1600],
        }

    async def _tool_web_search(self, args: Dict[str, Any]) -> Dict[str, Any]:
        query = str(args.get("query") or "").strip()
        max_results = int(args.get("maxResults") or 5)
        if not query:
            return {"ok": False, "error": "EMPTY_QUERY"}
        try:
            async with httpx.AsyncClient(
                timeout=15.0,
                follow_redirects=False,
                headers={"User-Agent": "Mozilla/5.0 WorkPlatformAI-v3"},
            ) as client:
                resp = await _get_with_safe_redirects(
                    client,
                    "https://html.duckduckgo.com/html/",
                    params={"q": query},
                )
                resp.raise_for_status()
                items: List[Dict[str, str]] = []
                for m in re.finditer(
                    r'<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)</a>',
                    resp.text,
                    re.IGNORECASE,
                ):
                    href = html.unescape(m.group(1))
                    title = html.unescape(re.sub(r"<[^>]+>", "", m.group(2))).strip()
                    if href and title:
                        items.append({"title": title, "url": href})
                    if len(items) >= max_results:
                        break
                return {"ok": True, "query": query, "results": items}
        except Exception as exc:
            return {
                "ok": False,
                "query": query,
                "results": [],
                "note": f"联网搜索不可达或受限（{exc}），请改用已知 URL 或本地 FTS5 知识库。",
            }

    def _tool_vault_list(self, args: Dict[str, Any]) -> Dict[str, Any]:
        sub = str(args.get("subPath") or "").strip()
        base = self._base_vault_dir()
        target = (base / sub).resolve() if sub else base
        if not _is_inside(base, target) and target != base:
            raise ValueError("PATH_TRAVERSAL_BLOCKED")
        if not target.exists():
            return {"ok": True, "files": []}
        files: List[Dict[str, Any]] = []
        for p in sorted(target.rglob("*")):
            if p.is_file() and ".git" not in p.parts:
                files.append(
                    {
                        "relPath": str(p.relative_to(VAULT_ROOT.resolve())).replace("\\", "/"),
                        "sizeBytes": p.stat().st_size,
                    }
                )
                if len(files) >= 60:
                    break
        return {"ok": True, "files": files}

    def _tool_vault_read(self, args: Dict[str, Any]) -> Dict[str, Any]:
        rel = str(args.get("relPath") or "")
        max_chars = int(args.get("maxChars") or 12000)
        target = self._resolve_vault_target(rel)
        if not target.exists() or not target.is_file():
            raise ValueError(f"FILE_NOT_FOUND: {rel}")
        text = target.read_text(encoding="utf-8", errors="replace")
        return {
            "ok": True,
            "relPath": str(target.relative_to(VAULT_ROOT.resolve())).replace("\\", "/"),
            "content": text[:max_chars],
            "totalChars": len(text),
        }

    async def _tool_vault_write(self, args: Dict[str, Any]) -> Dict[str, Any]:
        rel = str(args.get("relPath") or "")
        content = str(args.get("content") or "")
        reg_art = bool(args.get("registerArtifact", False))
        art_title = str(args.get("artifactTitle") or Path(rel).name)

        target = self._resolve_vault_target(rel)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")
        rel_vault = str(target.relative_to(VAULT_ROOT.resolve())).replace("\\", "/")

        art_id = None
        if reg_art and self.task_id:
            art = await self.mcp.call_tool(
                "workbench.artifacts.register",
                {
                    "taskId": self.task_id,
                    "artifactType": "document",
                    "title": art_title,
                    "vaultPath": rel_vault,
                    "mimeType": "text/markdown" if target.suffix.lower() == ".md" else "text/plain",
                },
            )
            art_id = (art or {}).get("id")

        return {
            "ok": True,
            "vaultPath": rel_vault,
            "bytesWritten": len(content.encode("utf-8")),
            "artifactId": art_id,
        }

    async def _tool_media_breakdown(self, args: Dict[str, Any]) -> Dict[str, Any]:
        url = str(args.get("url") or "").strip()
        if not url:
            raise ValueError("URL_REQUIRED")
        job = await self.mcp.call_tool(
            "workbench.jobs.submit",
            {
                "taskId": self.task_id,
                "jobType": "video.download_breakdown",
                "params": {"urls": [url], "vault_path": self.task_vault_path},
                "onCompleteEvent": "video.breakdown_ready",
            },
        )
        return {"ok": True, "job": job}

    def _tool_sandbox_list(self) -> Dict[str, Any]:
        sb = self._sandbox_dir()
        files = [
            str(p.relative_to(sb)).replace("\\", "/")
            for p in sorted(sb.rglob("*"))
            if p.is_file() and ".git" not in p.parts
        ]
        return {"ok": True, "files": files[:80]}

    def _tool_sandbox_read(self, args: Dict[str, Any]) -> Dict[str, Any]:
        sb = self._sandbox_dir()
        rel = str(args.get("filePath") or "").lstrip("/\\")
        target = (sb / rel).resolve()
        if not _is_inside(sb, target):
            raise ValueError("SANDBOX_PATH_TRAVERSAL_BLOCKED")
        if not target.exists():
            raise ValueError(f"FILE_NOT_FOUND: {rel}")
        return {"ok": True, "filePath": rel, "content": target.read_text(encoding="utf-8", errors="replace")[:16000]}

    def _tool_sandbox_write(self, args: Dict[str, Any]) -> Dict[str, Any]:
        sb = self._sandbox_dir()
        rel = str(args.get("filePath") or "").lstrip("/\\")
        content = str(args.get("content") or "")
        target = (sb / rel).resolve()
        if not _is_inside(sb, target):
            raise ValueError("SANDBOX_PATH_TRAVERSAL_BLOCKED")
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")
        return {"ok": True, "filePath": rel, "bytesWritten": len(content.encode("utf-8"))}

    async def _tool_sandbox_run_test(self, args: Dict[str, Any]) -> Dict[str, Any]:
        sb = self._sandbox_dir()
        runner = str(args.get("testRunner") or "node_test")
        argv = ["npm", "test"] if runner == "npm_test" else ["node", "--test"]
        proc = await asyncio.create_subprocess_exec(
            *argv,
            cwd=str(sb),
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        register_active_proc(self.run_id, proc)
        try:
            stdout_b, stderr_b = await asyncio.wait_for(proc.communicate(), timeout=60)
        finally:
            unregister_active_proc(self.run_id, proc)
        return {
            "ok": proc.returncode == 0,
            "exitCode": proc.returncode,
            "stdout": stdout_b.decode("utf-8", errors="replace")[:4000],
            "stderr": stderr_b.decode("utf-8", errors="replace")[:2000],
        }

    async def _tool_team_delegate(self, args: Dict[str, Any]) -> Dict[str, Any]:
        if not self.delegate_fn:
            return {"ok": False, "error": "DELEGATION_NOT_ENABLED_AT_THIS_DEPTH"}
        target_agent = str(args.get("agentId") or "").strip()
        instruction = str(args.get("instruction") or "").strip()
        if not target_agent or not instruction:
            raise ValueError("agentId and instruction are required")
        if self.allowed_delegates and target_agent not in self.allowed_delegates:
            raise ValueError(
                f"DELEGATE_NOT_ALLOWED: {target_agent} not in {self.allowed_delegates}"
            )
        return await self.delegate_fn(target_agent, instruction)

    async def _tool_team_fanout(self, args: Dict[str, Any]) -> Dict[str, Any]:
        if not self.delegate_fn:
            return {"ok": False, "error": "DELEGATION_NOT_ENABLED_AT_THIS_DEPTH"}
        assignments = args.get("assignments") or []
        if not isinstance(assignments, list) or not assignments:
            raise ValueError("assignments array required")

        async def _run_one(item: Dict[str, Any]) -> Dict[str, Any]:
            aid = str(item.get("agentId") or "").strip()
            instr = str(item.get("instruction") or "").strip()
            if self.allowed_delegates and aid not in self.allowed_delegates:
                return {"ok": False, "agentId": aid, "error": "DELEGATE_NOT_ALLOWED"}
            return await self.delegate_fn(aid, instr)

        results = await asyncio.gather(*(_run_one(a) for a in assignments[:5]), return_exceptions=False)
        return {"ok": True, "count": len(results), "reports": results}

    async def _exec_custom(self, tdef: Dict[str, Any], args: Dict[str, Any]) -> Dict[str, Any]:
        tool_type = tdef.get("toolType")
        cfg = tdef.get("config") or {}

        def _interp(template: str) -> str:
            def _rep(m: re.Match[str]) -> str:
                key = m.group(1).strip()
                return str(args.get(key, ""))
            return re.sub(r"\{\{([^}]+)\}\}", _rep, template)

        if tool_type == "http_webhook":
            url = _interp(str(cfg.get("url") or ""))
            method = str(cfg.get("method") or "POST").upper()
            parsed = _assert_safe_url(url)
            use_proxy = (parsed.hostname or "").lower() not in RUNTIME_FETCH_ALLOWLIST
            headers = {str(k): _interp(str(v)) for k, v in (cfg.get("headers") or {}).items()}
            async with httpx.AsyncClient(timeout=20.0, trust_env=use_proxy) as client:
                if method == "GET":
                    resp = await client.get(url, params=args, headers=headers)
                else:
                    resp = await client.request(method, url, json=args, headers=headers)
                return {
                    "ok": resp.is_success,
                    "statusCode": resp.status_code,
                    "body": resp.text[:4000],
                }

        if tool_type == "shell_template":
            # Phase 0：禁用宿主机 shell 执行面（R1 免审批 RCE）；旧注册记录也不得执行。
            return {
                "ok": False,
                "error": "SHELL_TEMPLATE_DISABLED: shell_template custom tools are disabled",
            }

        raise ValueError(f"UNSUPPORTED_CUSTOM_TOOL_TYPE: {tool_type}")
