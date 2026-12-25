import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional

from ..config import VAULT_ROOT
from ..mcp_client import WorkbenchMcpClient


def _extract_search_keywords(text: str) -> str:
    cleaned = re.sub(r"https?://\S+", " ", text or "")
    tokens = re.findall(r"[\u4e00-\u9fff]{2,8}|[a-zA-Z0-9_-]{3,20}", cleaned)
    dedup: List[str] = []
    for tok in tokens:
        if tok not in dedup:
            dedup.append(tok)
        if len(dedup) >= 4:
            break
    return " ".join(dedup)


def compact_conversation_history(
    messages: List[Dict[str, Any]],
    max_recent: int = 8,
    max_total_chars: int = 8000,
) -> List[Dict[str, str]]:
    """
    上下文自动压缩器：
    当会话历史较长时，将早期对话压缩为精炼的 Working Context 摘要，
    完整保留最近 `max_recent` 条原始交互，避免长会话撑爆上下文或丢失核心结论。
    """
    normalized: List[Dict[str, str]] = []
    for m in messages:
        role = m.get("role", "user")
        content = str(m.get("content") or "").strip()
        if not content:
            continue
        if role in ("user", "assistant"):
            normalized.append({"role": role, "content": content})
        elif role == "system":
            meta = m.get("metaJson")
            if isinstance(meta, str):
                try:
                    meta = json.loads(meta)
                except Exception:
                    meta = {}
            if isinstance(meta, dict) and meta.get("parseEvent") == "ready":
                parts = [f"[后台解析已汇总] {content}"]
                parsed_title = str(meta.get("parsedTitle") or "").strip()
                parsed_excerpt = str(meta.get("parsedExcerpt") or "").strip()
                if parsed_title and parsed_title not in content:
                    parts.append(f"标题：{parsed_title}")
                if parsed_excerpt and parsed_excerpt not in content:
                    parts.append(f"内容摘录：\n{parsed_excerpt}")
                normalized.append({"role": "assistant", "content": "\n".join(parts)})

    total_chars = sum(len(x["content"]) for x in normalized)
    if len(normalized) <= max_recent and total_chars <= max_total_chars:
        return normalized

    head = normalized[:-max_recent] if len(normalized) > max_recent else []
    tail = normalized[-max_recent:]

    if not head:
        return [
            {"role": m["role"], "content": m["content"][:2400]}
            for m in tail
        ]

    digest_lines: List[str] = []
    for item in head[-20:]:
        tag = "用户" if item["role"] == "user" else "助手"
        snippet = re.sub(r"\s+", " ", item["content"])[:240]
        digest_lines.append(f"- {tag}: {snippet}")

    compacted_summary = (
        "[历史会话自动压缩摘要（更早轮次）]\n" + "\n".join(digest_lines)
    )
    return [{"role": "assistant", "content": compacted_summary}] + [
        {"role": m["role"], "content": m["content"][:2400]} for m in tail
    ]


async def assemble_seven_layer_context(
    mcp: WorkbenchMcpClient,
    agent: Dict[str, Any],
    prompt: str,
    task_id: Optional[str] = None,
    session_id: Optional[str] = None,
    team: Optional[Dict[str, Any]] = None,
    max_steps: int = 12,
    workspace_path: Optional[str] = None,
) -> Dict[str, Any]:
    """
    7 层上下文与分层记忆装配器：
    L1 角色身份与系统指令 | L2 Markdown Skills | L3 已确认分层记忆 |
    L4 FTS5 知识库证据 | L5 当前任务与 Vault 文件全景 | L6 压缩后的会话历史 | L7 团队协作与预算边界
    """
    # L3a: Personal Live Brief（爱好、习惯、雷区、今日 Top-3、目标健康度与风险）
    user_brief: Optional[Dict[str, Any]] = None
    brief_markdown = ""
    try:
        user_brief = await mcp.read_resource("workbench://user/brief")
        if isinstance(user_brief, dict):
            brief_markdown = str(user_brief.get("briefMarkdown") or "").strip()
    except Exception:
        user_brief = None
        brief_markdown = ""

    # L3: Confirmed Memories across agent's scopes
    memory_scopes: List[str] = list(agent.get("memoryScopes") or ["global"])
    if team and team.get("sharedMemoryScope") and team["sharedMemoryScope"] not in memory_scopes:
        memory_scopes.append(team["sharedMemoryScope"])

    seen_mem_ids = set()
    memories: List[str] = []
    for sc in memory_scopes[:4]:
        try:
            rows = await mcp.read_resource(f"workbench://memories/confirmed?scope={sc}")
            for m in rows or []:
                mid = m.get("id")
                if mid and mid not in seen_mem_ids:
                    seen_mem_ids.add(mid)
                    memories.append(f"[{m.get('scope')}/{m.get('type')}] {m.get('content')}")
        except Exception:
            pass

    # L5: Task full context + Vault files（无 task 时使用会话临时工作空间）
    task_detail: Optional[Dict[str, Any]] = None
    task_vault_path = ""
    vault_files: List[str] = []
    base_dir: Optional[Path] = None
    if task_id:
        try:
            task_detail = await mcp.read_resource(f"workbench://tasks/{task_id}/context")
            task_obj = (task_detail or {}).get("task") or {}
            task_vault_path = str(task_obj.get("vaultPath") or "")
        except Exception:
            task_detail = None

    if not task_vault_path and workspace_path:
        try:
            candidate = (VAULT_ROOT / str(workspace_path)).resolve()
            if candidate.is_relative_to(VAULT_ROOT.resolve()) and candidate.exists() and candidate.is_dir():
                task_vault_path = str(workspace_path)
                base_dir = candidate
        except Exception:
            base_dir = None

    if base_dir is None and task_vault_path:
        try:
            candidate = (VAULT_ROOT / task_vault_path).resolve()
            if candidate.is_relative_to(VAULT_ROOT.resolve()) and candidate.exists() and candidate.is_dir():
                base_dir = candidate
        except Exception:
            base_dir = None

    if base_dir is not None:
        for p in sorted(base_dir.rglob("*")):
            if p.is_file() and ".git" not in p.parts:
                rel = str(p.relative_to(base_dir)).replace("\\", "/")
                vault_files.append(rel)
                if len(vault_files) >= 35:
                    break

    # L4: Relevant Knowledge Base snippets via FTS5
    kb_hits: List[str] = []
    search_q = _extract_search_keywords(
        prompt + " " + (((task_detail or {}).get("task") or {}).get("title") or "")
    )
    if search_q:
        try:
            hits = await mcp.call_tool(
                "workbench.knowledge.search",
                {"query": search_q, "limit": 4},
            )
            for h in hits or []:
                kb_hits.append(
                    f"- 《{h.get('sourceTitle', '知识片段')}》({h.get('locator', '')}): {str(h.get('content', ''))[:220]}"
                )
        except Exception:
            pass

    # L6: Session History with auto-compaction
    history_messages: List[Dict[str, str]] = []
    if session_id:
        try:
            ses_detail = await mcp.api_get(f"/api/v1/sessions/{session_id}")
            raw_msgs = (ses_detail or {}).get("messages") or []
            # 排除最后一条（即当前 prompt 本身，避免重复）
            if raw_msgs and raw_msgs[-1].get("role") == "user":
                raw_msgs = raw_msgs[:-1]
            history_messages = compact_conversation_history(raw_msgs)
        except Exception:
            history_messages = []

    # Build L1-L7 System Prompt
    sections: List[str] = []
    sections.append(
        f"# 角色身份：{agent.get('name', agent.get('id'))} (`{agent.get('id')}`)\n"
        f"{agent.get('systemPrompt') or agent.get('description') or '你是 WorkPlatform v3 的自主执行 Agent。'}\n"
        "核心原则：\n"
        "1. 你拥有真实工具调用能力，凡是能通过工具抓取/下载/读写/登记/排期完成的动作，必须直接调用工具落地，不要纸上谈兵。\n"
        "2. 严禁虚构文件内容、链接内容或统计数据；所有结论须附带文件路径、Artifact ID 或工具返回证据。\n"
        "3. 遇到需要人类拍板的 R2/R3 风险操作，系统会自动挂起审批并保存断点，你只需如实发起调用即可。"
    )

    if agent.get("skillsText"):
        sections.append(f"## 已挂载技能 SOP（Skills）\n{agent['skillsText']}")

    if brief_markdown:
        sections.append(f"## 个人全貌画像与当前焦点（Personal Live Brief）\n{brief_markdown}")

    if memories:
        sections.append("## 已确认个人记忆（Long-Term Confirmed Memories）\n" + "\n".join(f"- {m}" for m in memories[:12]))

    if kb_hits:
        sections.append("## 相关本地知识库引用（FTS5 Knowledge）\n" + "\n".join(kb_hits))

    if task_detail and task_detail.get("task"):
        t = task_detail["task"]
        todos = t.get("todosJson") or []
        refs = t.get("referencesJson") or []
        arts = task_detail.get("artifacts") or []
        criteria = task_detail.get("criteria") or []
        lines = [
            f"- Task ID: `{t['id']}` | 编号: `{t['displayCode']}` | 分类: `{t['categoryDir']}` | 状态: `{t['status']}` (v{t['version']})",
            f"- 标题: {t['title']}",
            f"- Vault 目录: `{t['vaultPath']}`",
        ]
        if t.get("goalNote"):
            lines.append(f"- 目标说明: {t['goalNote']}")
        if t.get("progress"):
            lines.append(f"- 当前进展: {t['progress']}")
        if refs:
            lines.append("- 参考链接: " + "; ".join(f"{r.get('title') or 'ref'}: {r.get('url')}" for r in refs[:8]))
        if todos:
            lines.append(
                "- 待办清单: "
                + "; ".join(f"[{'x' if td.get('done') else ' '}] {td.get('text')}" for td in todos[:12])
            )
        if criteria:
            lines.append(
                "- 闭环验收标准: "
                + "; ".join(f"{c.get('title')} (证据数={len(c.get('evidence') or [])})" for c in criteria[:6])
            )
        if arts:
            lines.append("- 已有产物: " + "; ".join(f"{a.get('title')} (`{a.get('vaultPath')}`)" for a in arts[:8]))
        if vault_files:
            lines.append("- 目录内现有文件: " + ", ".join(vault_files[:20]))
        sections.append("## 当前任务上下文（Active Task Context）\n" + "\n".join(lines))

    if workspace_path and not (task_detail and task_detail.get("task")):
        ws_lines = [f"- 工作空间: `{workspace_path}`（会话临时/工作空间，工具相对路径以此为根）"]
        if vault_files:
            ws_lines.append("- 文件: " + ", ".join(vault_files[:25]))
        sections.append("## 当前会话工作空间（Session Workspace）\n" + "\n".join(ws_lines))

    if session_id:
        try:
            parse_jobs = await mcp.api_get(
                "/api/v1/parse-jobs", params={"sessionId": session_id, "limit": 10}
            )
            if isinstance(parse_jobs, list) and parse_jobs:
                pj_lines: List[str] = []
                for pj in parse_jobs[:10]:
                    params = pj.get("paramsJson") or {}
                    result = pj.get("resultJson") or {}
                    if isinstance(params, str):
                        try:
                            params = json.loads(params)
                        except Exception:
                            params = {}
                    if isinstance(result, str):
                        try:
                            result = json.loads(result)
                        except Exception:
                            result = {}
                    src = params.get("source") or {}
                    src_label = src.get("url") if src.get("type") == "url" else src.get("vaultPath")
                    doc = result.get("parsedDocumentPath") or ""
                    pj_lines.append(
                        f"- `{pj.get('id')}` 状态={pj.get('status')} 进度={pj.get('progress')}% "
                        f"来源={src_label or '未知'} 结果文档={doc or '未生成'}"
                    )
                sections.append("## 解析任务上下文（Parse Jobs）\n" + "\n".join(pj_lines))
        except Exception:
            pass

    if team:
        member_lines = [
            f"- `{m.get('agentId')}` ({m.get('role')}): {m.get('handoffRule')}"
            for m in (team.get("members") or [])
        ]
        sections.append(
            f"## 团队协作上下文（Agent Team: {team.get('name')} · mode={team.get('mode')}）\n"
            "你可以通过 `team.delegate`（单点委派）或 `team.fanout`（并行委派）调度以下专职成员：\n"
            + "\n".join(member_lines)
        )
    elif agent.get("canDelegateTo"):
        sections.append(
            "## 可委派子 Agent（Sub-Agents）\n"
            + ", ".join(f"`{aid}`" for aid in agent["canDelegateTo"])
            + "（通过 `team.delegate` 或 `team.fanout` 调度）"
        )

    sections.append(
        f"## 运行预算边界\n最大推理步数: {max_steps} 步；请高效合并工具调用并在完成后给出清晰的中文结果总结。"
    )

    return {
        "system_prompt": "\n\n".join(sections),
        "history_messages": history_messages,
        "task_detail": task_detail,
        "task_vault_path": task_vault_path,
        "memories": memories,
        "user_brief": user_brief,
        "vault_files": vault_files,
    }
