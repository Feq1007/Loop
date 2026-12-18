import json
from typing import Any, Dict, List
from .config import LLM_MODE, OPENAI_API_KEY, OPENAI_BASE_URL, OPENAI_MODEL


async def generate_topic_proposals(
    task_title: str,
    goal_note: str,
    memories: List[str],
    skills_text: str,
) -> Dict[str, Any]:
    if LLM_MODE == "openai" and OPENAI_API_KEY:
        from openai import AsyncOpenAI

        client = AsyncOpenAI(api_key=OPENAI_API_KEY, base_url=OPENAI_BASE_URL)
        prompt = (
            f"你是视频筹备专家，请严格遵循以下 Skill SOP 与用户习惯记忆，为视频任务生成 3 个差异化选题。\n"
            f"任务标题：{task_title}\n目标说明：{goal_note}\n"
            f"用户已确认习惯记忆：{memories}\n\n{skills_text}\n\n"
            f'请仅输出合法 JSON：{{"summary": "拉片与切入点一句话摘要", '
            f'"options": [{{"id": "opt_1", "title": "选题标题", "desc": "节奏与亮点说明"}}]}}'
        )
        resp = await client.chat.completions.create(
            model=OPENAI_MODEL,
            messages=[{"role": "user", "content": prompt}],
            response_format={"type": "json_object"},
        )
        return json.loads(resp.choices[0].message.content or "{}")

    mem_hint = memories[0][:38] + "..." if memories else "高密度直入主题"
    return {
        "summary": f"已完成参考片拆解，并注入你的已确认习惯记忆（{mem_hint}），产出 3 个候选方向：",
        "options": [
            {
                "id": "opt_1",
                "title": f"【第一视角微缩漫游】{task_title}（强视觉叙事版）",
                "desc": "前 15 秒直接抛出画面延迟卡顿冲突，随后镜头缩进芯片内部按数据流串联全链路，节奏极快。",
            },
            {
                "id": "opt_2",
                "title": f"【反常识拆解】为什么你以为的《{task_title}》其实慢了 1000 倍？",
                "desc": "以时间尺度对比制造悬念（纳秒 vs 毫秒），用 3 个高密度可视化类比讲透底层瓶颈。",
            },
            {
                "id": "opt_3",
                "title": f"【极客实测对照】把《{task_title}》拆成 5 个可视关卡逐级通关",
                "desc": "游戏化关卡进度条贯穿全片，适合 B 站/YouTube 10 分钟中长科普高完播结构。",
            },
        ],
    }


async def generate_script_markdown(
    task_title: str,
    selected_option: Dict[str, Any],
    user_comment: str,
    memories: List[str],
) -> str:
    if LLM_MODE == "openai" and OPENAI_API_KEY:
        from openai import AsyncOpenAI

        client = AsyncOpenAI(api_key=OPENAI_API_KEY, base_url=OPENAI_BASE_URL)
        prompt = (
            f"请基于已确认选题《{selected_option.get('title')}》撰写初版分镜剧本（Markdown 表格，含时间轴/画面/旁白）。\n"
            f"任务：{task_title}\n用户修改意见：{user_comment}\n用户习惯记忆：{memories}"
        )
        resp = await client.chat.completions.create(
            model=OPENAI_MODEL,
            messages=[{"role": "user", "content": prompt}],
        )
        return resp.choices[0].message.content or ""

    mem_line = memories[0] if memories else "默认高密度科普规范"
    comment_line = user_comment or "无额外修改"
    title_line = selected_option.get("title", task_title)
    return (
        f"# 视频分镜剧本初稿 · {title_line}\n\n"
        f"> **生成来源**：Python AI Worker (`video_prep_agent`) · 已融合用户审批修改意见：「{comment_line}」\n"
        f"> **生效习惯记忆**：{mem_line}\n\n"
        "## 分镜时间轴\n\n"
        "| 时间段 | 画面设计（移轴微缩风） | 旁白文案（直入冲突） | 节奏提示 |\n"
        "| :--- | :--- | :--- | :--- |\n"
        "| 00:00 - 00:15 | 宏观俯拍微缩电路板，一束高亮脉冲瞬间卡在总线关卡 | 就在你按下启动键的 16 毫秒里，这台机器内部刚刚经历了一场千亿次级别的交通调度。 | 零寒暄，直接抛悬念 |\n"
        "| 00:15 - 02:30 | 镜头推入核心模块，分层剖面展示指令队列与缓存命中 | 很多人以为瓶颈在算力，其实真正拖慢脚步的是数据搬运的物理距离…… | 配合简洁信息图卡片 |\n"
        "| 02:30 - 06:00 | 关键管线逐级点亮，对比优化前后帧时间瀑布图 | 当我们把这条链路拆开看，会发现三个决定体验上限的隐形机关。 | 每 90 秒给一次小结论 |\n"
        "| 06:00 - 08:00 | 镜头拉远回到完整桌面，画面丝滑点亮收尾 | 下一次看到屏幕亮起，你看到的不再只是像素，而是一整座精密运转的微型城市。 | 干净收束，引导下期 |\n"
    )
