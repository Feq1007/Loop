from typing import Any, Dict
from ..mcp_client import WorkbenchMcpClient

mcp = WorkbenchMcpClient()


async def distill_post_mortem_memory(
    task_id: str, category_dir: str, closure_summary: str
) -> Dict[str, Any]:
    """
    每次任务/视频闭环后自动触发：读取本次任务的结论与闭环总结，
    提炼 1 条高价值程序性经验作为 inferred 候选记忆，等待用户在闭环页一键确认入库。
    """
    scope = "video-studio" if category_dir == "03_视频制作" else "global"
    detail = await mcp.read_resource(f"workbench://tasks/{task_id}/context")
    task = detail["task"]

    candidate_text = (
        f"在完成《{task['title']}》的复盘中验证有效：{closure_summary}。"
        f"（后续同类 {category_dir} 任务筹备时优先沿用此节奏与验收标准）"
    )

    mem = await mcp.call_tool(
        "workbench.memory.propose_candidate",
        {
            "scope": scope,
            "type": "procedural",
            "content": candidate_text,
            "sourceType": "task_closure",
            "sourceId": task_id,
            "confidence": 0.82,
        },
        idempotency_key=f"distill_{task_id}",
    )
    return mem
