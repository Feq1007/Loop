from pathlib import Path
import time
from typing import Any, Dict, List, Optional
import yaml

from ..config import PLUGINS_ROOT, RUNTIME_ROOT
from ..mcp_client import WorkbenchMcpClient


class RuntimeRegistry:
    """
    统一运行时注册表加载器：
    优先从 TS Core (`/api/v1/runtime/overview`) 拉取最新热更新的 Skills / Agents / Teams / Tools
    （包含用户在 Web/API 创建的自定义技能、工具、Agent 与团队），并辅以本地磁盘回退。
    """

    def __init__(self, mcp: WorkbenchMcpClient) -> None:
        self.mcp = mcp
        self._overview_cache: Optional[Dict[str, Any]] = None
        self._overview_cache_at = 0.0
        self._overview_ttl_seconds = 2.0

    async def fetch_overview(self, force_refresh: bool = False) -> Dict[str, Any]:
        now = time.monotonic()
        if (
            not force_refresh
            and self._overview_cache is not None
            and now - self._overview_cache_at < self._overview_ttl_seconds
        ):
            return self._overview_cache
        try:
            data = await self.mcp.api_get("/api/v1/runtime/overview")
            if isinstance(data, dict):
                self._overview_cache = data
                self._overview_cache_at = now
                return data
        except Exception:
            pass
        return self._load_local_fallback()

    def _load_local_fallback(self) -> Dict[str, Any]:
        skills: List[Dict[str, Any]] = []
        agents: List[Dict[str, Any]] = []
        teams: List[Dict[str, Any]] = []

        skills_dir = RUNTIME_ROOT / "skills"
        if skills_dir.exists():
            for f in sorted(skills_dir.glob("*.md")):
                skills.append(
                    {
                        "id": f.stem,
                        "name": f.stem,
                        "content": f.read_text(encoding="utf-8"),
                        "source": "runtime",
                    }
                )

        agents_dir = RUNTIME_ROOT / "agents"
        if agents_dir.exists():
            for f in sorted(agents_dir.glob("*.yaml")):
                raw = yaml.safe_load(f.read_text(encoding="utf-8")) or {}
                agents.append(
                    {
                        "id": raw.get("id", f.stem),
                        "name": raw.get("name", f.stem),
                        "description": raw.get("description", ""),
                        "modelSlot": raw.get("model_slot", "cloud-reasoning"),
                        "systemPrompt": raw.get("system_prompt", ""),
                        "skills": raw.get("skills", []),
                        "tools": raw.get("tools", []),
                        "memoryScopes": raw.get("memory_scopes", ["global"]),
                        "canDelegateTo": raw.get("can_delegate_to", []),
                        "interruptBefore": raw.get("interrupt_before", []),
                        "budget": {
                            "maxSteps": (raw.get("budget") or {}).get("max_steps", 12),
                            "maxRuntimeSeconds": (raw.get("budget") or {}).get("max_runtime_seconds", 240),
                            "maxToolCalls": (raw.get("budget") or {}).get("max_tool_calls", 20),
                        },
                        "source": "runtime",
                    }
                )

        teams_dir = RUNTIME_ROOT / "teams"
        if teams_dir.exists():
            for f in sorted(teams_dir.glob("*.yaml")):
                raw = yaml.safe_load(f.read_text(encoding="utf-8")) or {}
                teams.append(
                    {
                        "id": raw.get("id", f.stem),
                        "name": raw.get("name", f.stem),
                        "description": raw.get("description", ""),
                        "mode": raw.get("mode", "supervisor"),
                        "leadAgent": raw.get("lead_agent", "general_executor_agent"),
                        "sharedMemoryScope": raw.get("shared_memory_scope", "global"),
                        "members": [
                            {
                                "agentId": m.get("agent_id", ""),
                                "role": m.get("role", ""),
                                "handoffRule": m.get("handoff_rule", ""),
                            }
                            for m in (raw.get("members") or [])
                            if isinstance(m, dict)
                        ],
                        "budget": {
                            "maxSteps": (raw.get("budget") or {}).get("max_steps", 16),
                            "maxRuntimeSeconds": (raw.get("budget") or {}).get("max_runtime_seconds", 300),
                        },
                    }
                )

        return {"skills": skills, "agents": agents, "teams": teams, "tools": []}

    def resolve_agent(self, overview: Dict[str, Any], agent_id: str) -> Dict[str, Any]:
        agents = overview.get("agents") or []
        chosen = next((a for a in agents if a.get("id") == agent_id), None)
        if not chosen:
            chosen = next((a for a in agents if a.get("id") == "general_executor_agent"), None)
        if not chosen:
            chosen = {
                "id": agent_id or "general_executor_agent",
                "name": agent_id or "通用任务执行官",
                "description": "默认通用执行 Agent",
                "systemPrompt": "你是 WorkPlatform v3 通用任务执行官，请调用工具务实完成用户交付。",
                "skills": [],
                "tools": [
                    "net.fetch_url",
                    "net.download_url",
                    "vault.list_files",
                    "vault.read_file",
                    "vault.write_file",
                    "workbench.tasks.update_progress",
                    "workbench.artifacts.register",
                ],
                "memoryScopes": ["global"],
                "canDelegateTo": [],
                "interruptBefore": [],
                "budget": {"maxSteps": 12, "maxRuntimeSeconds": 240, "maxToolCalls": 20},
            }

        # 装配 Markdown Skills 文本
        all_skills = overview.get("skills") or []
        skill_map = {s.get("id"): s for s in all_skills}
        chunks: List[str] = []
        plugin_id = chosen.get("pluginId")
        for ref in chosen.get("skills") or []:
            if ref in skill_map:
                sk = skill_map[ref]
                chunks.append(f"### SKILL [{sk.get('id')}] {sk.get('name', '')}\n{sk.get('content', '')}")
                continue
            # 兼容插件相对路径 ./skills/xxx.md
            if plugin_id:
                p = (PLUGINS_ROOT / plugin_id / ref).resolve()
                if p.exists() and p.is_file():
                    chunks.append(f"### SKILL [{plugin_id}/{p.stem}]\n{p.read_text(encoding='utf-8')}")
                    continue
            # 尝试按文件名 stem 匹配
            stem = Path(str(ref)).stem
            matched = next(
                (s for s in all_skills if s.get("id") == stem or str(s.get("id", "")).endswith(f"/{stem}")),
                None,
            )
            if matched:
                chunks.append(
                    f"### SKILL [{matched.get('id')}] {matched.get('name', '')}\n{matched.get('content', '')}"
                )

        enriched = dict(chosen)
        enriched["skillsText"] = "\n\n".join(chunks)
        return enriched

    def resolve_team(self, overview: Dict[str, Any], team_id: Optional[str]) -> Optional[Dict[str, Any]]:
        if not team_id:
            return None
        teams = overview.get("teams") or []
        return next((t for t in teams if t.get("id") == team_id), None)
