import uuid
from typing import Any, Dict
from ..config import LLM_MODE, OPENAI_API_KEY, OPENAI_BASE_URL, OPENAI_MODEL
from ..loader import load_agent_recipe
from ..mcp_client import WorkbenchMcpClient

mcp = WorkbenchMcpClient()


async def run_idea_brainstorm(session_id: str, task_id: str, user_prompt: str) -> Dict[str, Any]:
    """
    弹性升维深聊执行器：加载 idea-brainstorm Skill + 个人记忆，
    为用户拆解系列方向、切入点与下一步转化建议，并将结果写回 ai_sessions。
    """
    await mcp.emit_progress(
        "worker.progress",
        {
            "sessionId": session_id,
            "taskId": task_id,
            "step": "idea_brainstorm",
            "message": "Deep Worker 已接管会话，正在加载调研与发散 Skill...",
        },
    )

    detail = await mcp.read_resource(f"workbench://tasks/{task_id}/context")
    task = detail["task"]
    memories = await mcp.read_resource("workbench://memories/confirmed?scope=video-studio")
    mem_texts = [m["content"] for m in memories]
    recipe = load_agent_recipe("video-studio", "idea_brainstorm_agent")

    if LLM_MODE == "openai" and OPENAI_API_KEY:
        from openai import AsyncOpenAI

        client = AsyncOpenAI(api_key=OPENAI_API_KEY, base_url=OPENAI_BASE_URL)
        prompt = (
            f"你是用户的深度创意与选题参谋。用户正在讨论一个灵感，请结合用户的已确认风格记忆，"
            f"给出 3 个有纵深的切入角度、结构建议以及推荐转化的任务分类。\n"
            f"当前灵感标题：{task['title']}\n灵感笔记：{task.get('goalNote')}\n"
            f"用户最新追问：{user_prompt}\n用户习惯记忆：{mem_texts}\n\n{recipe.get('skills_text', '')}"
        )
        resp = await client.chat.completions.create(
            model=OPENAI_MODEL,
            messages=[{"role": "user", "content": prompt}],
        )
        reply = resp.choices[0].message.content or ""
    else:
        mem_note = mem_texts[0][:40] + "..." if mem_texts else "前15秒直入冲突、微缩信息图视觉"
        reply = (
            f"### 深度头脑风暴报告 ·《{task['title']}》\n\n"
            f"结合你的既定偏好（**{mem_note}**），建议从以下 3 个纵深切入：\n"
            f"1. **微观物理链路切入**：把抽象概念具象为微缩城市中的物流与调度，视觉抓手最强。\n"
            f"2. **时间尺度反差切入**：对比人类感知（100ms）与硬件底层（1ns）的百万倍尺度差，天然制造悬念。\n"
            f"3. **常见误区破壁切入**：先展示大众最容易误解的现象，再揭开真实底层机制。\n\n"
            f"**建议下一步**：方向已足够清晰，可直接点击下方 **「转为视频制作任务」**，我将自动对参考链接拉片并生成正式选题提案。"
        )

    msg = await mcp.call_tool(
        "workbench.sessions.append_message",
        {
            "sessionId": session_id,
            "role": "assistant",
            "content": reply,
            "meta": {"channel": "deep_worker", "agentProfile": "idea_brainstorm_agent"},
        },
        idempotency_key=f"bs_{session_id}_{uuid.uuid4().hex[:8]}",
    )

    await mcp.call_tool(
        "workbench.tasks.update_progress",
        {
            "taskId": task_id,
            "progress": "已完成深度头脑风暴与切入点拆解，可随时转化为正式任务。",
            "addConclusions": [f"完成弹性深度发散：{user_prompt[:30]}"],
        },
        idempotency_key=f"bs_prog_{task_id}_{uuid.uuid4().hex[:8]}",
    )

    return msg
