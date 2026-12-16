import uuid
from typing import Any, Dict, Optional
from ..config import LLM_MODE, OPENAI_API_KEY, OPENAI_BASE_URL, OPENAI_MODEL
from ..mcp_client import WorkbenchMcpClient

mcp = WorkbenchMcpClient()


async def run_action_review_analysis(
    start_date: Optional[str] = None, end_date: Optional[str] = None
) -> Dict[str, Any]:
    """
    场景 4 · 零幻觉跨周期行动分析：
    1) 先调用 MCP workbench.metrics.aggregate_review 获取确定性 SQL 指标；
    2) LLM 仅基于确定性数字提炼复盘结论，并提交 1 条 inferred 程序性记忆建议。
    """
    # TS Core 的 Zod schema 为 z.string().optional()，不接受 null；
    # 仅传非 None 的键，让服务端使用默认时间窗口。
    review_args: Dict[str, Any] = {}
    if start_date is not None:
        review_args["startDate"] = start_date
    if end_date is not None:
        review_args["endDate"] = end_date
    metrics = await mcp.call_tool(
        "workbench.metrics.aggregate_review",
        review_args,
    )
    summary = metrics.get("summary", {})
    hotspots = metrics.get("rescheduleHotspots", [])

    if LLM_MODE == "openai" and OPENAI_API_KEY:
        from openai import AsyncOpenAI

        client = AsyncOpenAI(api_key=OPENAI_API_KEY, base_url=OPENAI_BASE_URL)
        prompt = (
            "你是用户的行动复盘参谋。请严格基于以下 SQL 聚合事实（禁止编造任何未出现的数字），"
            "输出 3 条高密度复盘洞察与下周期调整建议：\n"
            f"{metrics}"
        )
        resp = await client.chat.completions.create(
            model=OPENAI_MODEL,
            messages=[{"role": "user", "content": prompt}],
        )
        narrative = resp.choices[0].message.content or ""
    else:
        hotspot_str = (
            f"高频改期任务：{hotspots[0]['displayCode']}（改期 {hotspots[0]['rescheduleCount']} 次）"
            if hotspots
            else "本周期无多次改期积压任务"
        )
        narrative = (
            f"### 跨周期行动复盘分析（确定性 SQL 事实驱动）\n\n"
            f"- **整体闭环率**：共追踪 {summary.get('totalTasks', 0)} 项任务，已完成 {summary.get('completedCount', 0)} 项"
            f"（完成率 **{summary.get('completionRatePct', 0)}%**），累计归档验收证据 {summary.get('verifiedEvidenceCount', 0)} 条。\n"
            f"- **知识与记忆沉淀**：新增知识库来源 {summary.get('knowledgeSourcesIndexed', 0)} 份，当前已确认长期记忆 {summary.get('confirmedMemoriesCount', 0)} 条。\n"
            f"- **风险焦点**：{hotspot_str}。建议下周期将单次专注块控制在 90 分钟以内并锁定关键路径。"
        )

    candidate_mem = await mcp.call_tool(
        "workbench.memory.propose_candidate",
        {
            "scope": "global",
            "type": "procedural",
            "content": (
                f"周期复盘沉淀（完成率 {summary.get('completionRatePct', 0)}%）："
                "单次排期严格限制在每日精力预算内，连续改期超过 2 次的任务必须拆分为 30 分钟最小验证动作。"
            ),
            "sourceType": "action_review",
            "confidence": 0.85,
        },
        idempotency_key=f"rev_mem_{uuid.uuid4().hex[:10]}",
    )

    return {
        "metrics": metrics,
        "narrative": narrative,
        "proposedMemory": candidate_mem,
    }
