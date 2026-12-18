from typing import Any, Dict, List, Optional, TypedDict
from langgraph.graph import StateGraph, START, END
from langgraph.types import interrupt, Command

from ..config import VAULT_ROOT
from ..loader import load_agent_recipe
from ..mcp_client import WorkbenchMcpClient
from ..llm import generate_topic_proposals, generate_script_markdown


class VideoPrepState(TypedDict, total=False):
    task_id: str
    plugin_id: str
    agent_profile: str
    thread_id: str
    breakdown_job_id: Optional[str]
    task_title: str
    goal_note: str
    vault_path: str
    task_version: int
    references: List[Dict[str, Any]]
    studio_state: Optional[Dict[str, Any]]
    memories: List[str]
    skills_text: str
    dispatched_job_id: Optional[str]
    proposals: Dict[str, Any]
    approval_id: str
    user_decision: Dict[str, Any]
    artifact_path: str
    status: str


mcp = WorkbenchMcpClient()
_compiled_graph: Optional[Any] = None


async def node_load_context(state: VideoPrepState) -> VideoPrepState:
    await mcp.emit_progress(
        "worker.progress",
        {
            "threadId": state["thread_id"],
            "step": "load_context",
            "message": "正在通过 MCP 读取任务上下文、拉片状态与已确认的 video-studio 经验记忆...",
        },
    )
    detail = await mcp.read_resource(f"workbench://tasks/{state['task_id']}/context")
    task = detail["task"]
    studio_state = detail.get("studioState")
    mem_rows = await mcp.read_resource("workbench://memories/confirmed?scope=video-studio")
    recipe = load_agent_recipe(
        state.get("plugin_id", "video-studio"),
        state.get("agent_profile", "video_prep_agent"),
    )

    return {
        "task_title": task["title"],
        "goal_note": task.get("goalNote") or "",
        "vault_path": task["vaultPath"],
        "task_version": task["version"],
        "references": task.get("referencesJson") or [],
        "studio_state": studio_state,
        "memories": [m["content"] for m in mem_rows],
        "skills_text": recipe.get("skills_text", ""),
    }


def route_after_context(state: VideoPrepState) -> str:
    """
    两段式异步回调路由：
    - 若任务携带参考链接且尚未完成拉片（studio_state.breakdownReady != True），
      先派发异步媒体拉片 Job 并立即退出，避免进程干等；
    - 当 Job 完成后触发 video.breakdown_ready 再次唤醒时，直接进入选题生成与 R2 审批挂起。
    """
    refs = state.get("references") or []
    studio = state.get("studio_state") or {}
    if len(refs) > 0 and not studio.get("breakdownReady") and not state.get("breakdown_job_id"):
        return "dispatch_media_job"
    return "ideate_and_submit"


async def node_dispatch_media_job(state: VideoPrepState) -> VideoPrepState:
    urls = [r.get("url") for r in (state.get("references") or []) if r.get("url")]
    job = await mcp.call_tool(
        "workbench.jobs.submit",
        {
            "taskId": state["task_id"],
            "jobType": "video.download_breakdown",
            "params": {
                "urls": urls,
                "vault_path": state["vault_path"],
            },
            "onCompleteEvent": "video.breakdown_ready",
        },
        idempotency_key=f"bd_job_{state['task_id']}",
    )

    await mcp.call_tool(
        "workbench.tasks.update_progress",
        {
            "taskId": state["task_id"],
            "progress": f"已派发本地参考片下载与 ASR 拉片任务 ({job['id']})，完成后将自动生成选题提案。",
        },
        idempotency_key=f"prog_job_{state['task_id']}",
    )

    return {
        "dispatched_job_id": job["id"],
        "status": "waiting_media_job",
    }


async def node_ideate_and_submit(state: VideoPrepState) -> VideoPrepState:
    await mcp.emit_progress(
        "worker.progress",
        {
            "threadId": state["thread_id"],
            "step": "breakdown_and_ideate",
            "message": "正在结合拉片结构与个人习惯记忆生成 3 个差异化选题提案...",
        },
    )
    studio = state.get("studio_state") or {}
    breakdown_note = ""
    if studio.get("breakdown"):
        highlights = studio["breakdown"].get("asrHighlights") or []
        breakdown_note = f"\n[参考片拉片亮点]: {'; '.join(highlights)}"

    proposals = await generate_topic_proposals(
        task_title=state["task_title"],
        goal_note=state.get("goal_note", "") + breakdown_note,
        memories=state.get("memories", []),
        skills_text=state.get("skills_text", ""),
    )

    approval = await mcp.call_tool(
        "workbench.approvals.submit_proposal",
        {
            "workerThreadId": state["thread_id"],
            "capability": "video.confirm_topic",
            "riskLevel": "R2",
            "targetType": "task",
            "targetId": state["task_id"],
            "expectedVersion": state["task_version"],
            "title": f"选题确认：{state['task_title']}",
            "cardSchema": proposals,
            "paramsSnapshot": {"taskId": state["task_id"], "proposals": proposals},
        },
        idempotency_key=f"topic_{state['thread_id']}",
    )

    await mcp.call_tool(
        "workbench.tasks.update_progress",
        {
            "taskId": state["task_id"],
            "progress": "已完成拉片与 3 个选题筹备，已挂起等待用户审批确认。",
        },
        idempotency_key=f"prog_wait_{state['thread_id']}",
    )

    return {
        "proposals": proposals,
        "approval_id": approval["id"],
        "status": "waiting_approval",
    }


async def node_wait_human_decision(state: VideoPrepState) -> VideoPrepState:
    decision_payload = interrupt(
        {
            "approval_id": state.get("approval_id"),
            "reason": "等待用户在 Web/App 勾选选题并补充修改意见",
        }
    )
    return {
        "user_decision": decision_payload,
        "status": "resumed",
    }


async def node_draft_script(state: VideoPrepState) -> VideoPrepState:
    decision = state.get("user_decision") or {}
    if decision.get("decision") == "rejected":
        await mcp.call_tool(
            "workbench.tasks.update_progress",
            {
                "taskId": state["task_id"],
                "progress": "用户驳回了当前选题提案，任务已暂停等待重新发散。",
            },
            idempotency_key=f"prog_rej_{state['thread_id']}",
        )
        return {"status": "rejected"}

    ud = decision.get("user_decision") or {}
    selected_id = ud.get("selectedOption")
    comment = ud.get("comment", "")

    options = state.get("proposals", {}).get("options", [])
    chosen = next(
        (o for o in options if o.get("id") == selected_id),
        options[0] if options else {"title": state["task_title"]},
    )

    await mcp.emit_progress(
        "worker.progress",
        {
            "threadId": state["thread_id"],
            "step": "draft_script",
            "message": f"已收到确认（{chosen.get('title')}），正在生成初版分镜剧本...",
        },
    )

    script_md = await generate_script_markdown(
        task_title=state["task_title"],
        selected_option=chosen,
        user_comment=comment,
        memories=state.get("memories", []),
    )

    rel_artifact_path = f"{state['vault_path']}/script_v1.md"
    full_path = (VAULT_ROOT / rel_artifact_path).resolve()
    full_path.parent.mkdir(parents=True, exist_ok=True)
    full_path.write_text(script_md, encoding="utf-8")

    art = await mcp.call_tool(
        "workbench.artifacts.register",
        {
            "taskId": state["task_id"],
            "artifactType": "script",
            "title": f"分镜剧本初稿 · {chosen.get('title')}",
            "vaultPath": rel_artifact_path,
            "mimeType": "text/markdown",
            "meta": {"selectedOption": selected_id, "comment": comment},
        },
        idempotency_key=f"art_{state['thread_id']}",
    )

    await mcp.call_tool(
        "workbench.tasks.add_evidence",
        {
            "taskId": state["task_id"],
            "evidenceType": "artifact",
            "evidenceRef": art["id"],
            "summary": f"已生成分镜剧本初稿 ({rel_artifact_path})",
        },
        idempotency_key=f"evd_{state['thread_id']}",
    )

    await mcp.call_tool(
        "workbench.tasks.update_progress",
        {
            "taskId": state["task_id"],
            "progress": f"初版分镜剧本已生成并登记至 {rel_artifact_path}，等待预览验收闭环。",
            "addConclusions": [f"确认选题方向：{chosen.get('title')}"],
        },
        idempotency_key=f"prog_done_{state['thread_id']}",
    )

    return {"artifact_path": rel_artifact_path, "status": "completed"}


def init_video_prep_graph(checkpointer: Any) -> None:
    global _compiled_graph
    builder = StateGraph(VideoPrepState)
    builder.add_node("load_context", node_load_context)
    builder.add_node("dispatch_media_job", node_dispatch_media_job)
    builder.add_node("ideate_and_submit", node_ideate_and_submit)
    builder.add_node("wait_human_decision", node_wait_human_decision)
    builder.add_node("draft_script", node_draft_script)

    builder.add_edge(START, "load_context")
    builder.add_conditional_edges(
        "load_context",
        route_after_context,
        {
            "dispatch_media_job": "dispatch_media_job",
            "ideate_and_submit": "ideate_and_submit",
        },
    )
    builder.add_edge("dispatch_media_job", END)
    builder.add_edge("ideate_and_submit", "wait_human_decision")
    builder.add_edge("wait_human_decision", "draft_script")
    builder.add_edge("draft_script", END)

    _compiled_graph = builder.compile(checkpointer=checkpointer)


async def start_video_prep_run(
    task_id: str,
    thread_id: str,
    plugin_id: str,
    agent_profile: str,
    breakdown_job_id: Optional[str] = None,
):
    if _compiled_graph is None:
        raise RuntimeError("video_prep_graph not initialized")
    cfg = {"configurable": {"thread_id": thread_id}}
    return await _compiled_graph.ainvoke(
        {
            "task_id": task_id,
            "thread_id": thread_id,
            "plugin_id": plugin_id,
            "agent_profile": agent_profile,
            "breakdown_job_id": breakdown_job_id,
        },
        config=cfg,
    )


async def resume_video_prep_run(thread_id: str, decision_payload: Dict[str, Any]):
    if _compiled_graph is None:
        raise RuntimeError("video_prep_graph not initialized")
    cfg = {"configurable": {"thread_id": thread_id}}
    return await _compiled_graph.ainvoke(Command(resume=decision_payload), config=cfg)
