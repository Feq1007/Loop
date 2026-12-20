import asyncio
import json
import re
import time
import uuid
from typing import Any, Awaitable, Callable, Dict, List, Optional, Tuple, TypedDict
from langgraph.graph import StateGraph, START, END
from langgraph.types import interrupt, Command

from ..config import LLM_MODE, OPENAI_API_KEY, OPENAI_BASE_URL, OPENAI_MODEL
from ..mcp_client import WorkbenchMcpClient
from .registry import RuntimeRegistry
from .memory_context import assemble_seven_layer_context
from .tools import RuntimeToolExecutor, kill_active_procs


class RuntimeGraphState(TypedDict, total=False):
    run_id: str
    thread_id: str
    parent_run_id: Optional[str]
    session_id: Optional[str]
    task_id: Optional[str]
    workspace_path: Optional[str]
    agent_id: str
    team_id: Optional[str]
    mode: str
    prompt: str
    depth: int
    max_steps: int
    max_runtime_seconds: int
    started_at: float
    metadata: Dict[str, Any]

    task_vault_path: str
    messages: List[Dict[str, Any]]
    pending_tool_calls: List[Dict[str, Any]]
    tool_calls_used: List[str]
    step_count: int
    final_answer: str
    status: str
    interrupt_kind: Optional[str]
    approval_id: Optional[str]
    resume_payload: Optional[Dict[str, Any]]
    deferred_steering_note: Optional[str]
    error_message: Optional[str]


mcp = WorkbenchMcpClient()
registry = RuntimeRegistry(mcp)
_compiled_runtime_graph: Optional[Any] = None

# 内存中同步缓存即时中断信号，配合 TS Core DB control_signal 实现毫秒级响应
_LOCAL_SIGNALS: Dict[str, Dict[str, str]] = {}


def set_local_interrupt_signal(run_id: str, signal: str, steering_note: str = "") -> None:
    _LOCAL_SIGNALS[run_id] = {"signal": signal, "steeringNote": steering_note}
    if signal == "cancel":
        kill_active_procs(run_id)


async def _poll_control_signal(run_id: str) -> Tuple[str, str]:
    local = _LOCAL_SIGNALS.get(run_id)
    if local and local.get("signal") not in ("", "none"):
        return local["signal"], local.get("steeringNote", "")
    remote = await mcp.get_run_control(run_id)
    sig = str(remote.get("controlSignal") or "none")
    note = str(remote.get("steeringNote") or "")
    return sig, note


async def _clear_control_signal(run_id: str) -> None:
    _LOCAL_SIGNALS.pop(run_id, None)
    await mcp.update_run_status(run_id, "running", clear_control_signal=True)


def _allowed_tools_from_state(state: RuntimeGraphState) -> Optional[List[str]]:
    """从 TS 侧传入的 metadata 中提取工具白名单；缺失时返回 None（兼容旧调用）。"""
    metadata = state.get("metadata") or {}
    raw = metadata.get("allowed_tools")
    if raw is None:
        return None
    if isinstance(raw, (list, tuple, set)):
        return [str(item) for item in raw]
    return None


def _mock_plan_next_action(
    prompt: str,
    messages: List[Dict[str, Any]],
    executor: RuntimeToolExecutor,
) -> Dict[str, Any]:
    """
    当 LLM_MODE=mock（或未配置 API Key）时的确定性工具规划器：
    根据提示词真实触发链接下载/抓取、团队委派、任务排期或审批，便于离线端到端验证。
    """
    tool_msgs = [m for m in messages if m.get("role") == "tool"]
    urls = re.findall(r"https?://[^\s)\]>\"']+", prompt)

    if not tool_msgs:
        if urls and "net.download_url" in executor.tool_by_name and any(
            kw in prompt for kw in ("下载", "保存", "拉取", "download")
        ):
            return {
                "content": "检测到用户提供链接并要求下载，正在调用 net.download_url 下载至任务 Vault 目录并登记产物。",
                "tool_calls": [
                    {
                        "id": f"call_{uuid.uuid4().hex[:8]}",
                        "name": "net.download_url",
                        "arguments": {"url": urls[0], "registerArtifact": True, "indexKnowledge": True},
                    }
                ],
            }
        if urls and "net.fetch_url" in executor.tool_by_name:
            return {
                "content": "正在调用 net.fetch_url 抓取目标链接正文内容。",
                "tool_calls": [
                    {
                        "id": f"call_{uuid.uuid4().hex[:8]}",
                        "name": "net.fetch_url",
                        "arguments": {"url": urls[0]},
                    }
                ],
            }
        if executor.allowed_delegates and any(kw in prompt for kw in ("委派", "团队", "调研")):
            return {
                "content": f"正在通过 team.delegate 委派给专职子 Agent ({executor.allowed_delegates[0]}) 协同执行。",
                "tool_calls": [
                    {
                        "id": f"call_{uuid.uuid4().hex[:8]}",
                        "name": "team.delegate",
                        "arguments": {
                            "agentId": executor.allowed_delegates[0],
                            "instruction": f"请协助完成子任务：{prompt}",
                        },
                    }
                ],
            }

    summary_parts = []
    for tm in tool_msgs:
        summary_parts.append(f"- 工具 `{tm.get('name')}` 返回：{str(tm.get('content'))[:300]}")
    body = "\n".join(summary_parts) if summary_parts else "已结合任务上下文与记忆完成分析。"
    return {
        "content": f"### 执行完成报告\n\n{body}\n\n所有结果均已同步至当前任务工作区。",
        "tool_calls": [],
    }


async def _call_llm_step(
    messages: List[Dict[str, Any]],
    executor: RuntimeToolExecutor,
    prompt: str,
    on_delta: Optional[Callable[[str], Awaitable[None]]] = None,
) -> Dict[str, Any]:
    if LLM_MODE == "openai" and OPENAI_API_KEY:
        from openai import AsyncOpenAI

        client = AsyncOpenAI(api_key=OPENAI_API_KEY, base_url=OPENAI_BASE_URL)
        kwargs: Dict[str, Any] = {
            "model": OPENAI_MODEL,
            "messages": messages,
            "temperature": 0.3,
            "stream": True,
        }
        if executor.openai_tools:
            kwargs["tools"] = executor.openai_tools
            kwargs["tool_choice"] = "auto"

        stream = await client.chat.completions.create(**kwargs)
        content_parts: List[str] = []
        pending_buf: List[str] = []
        pending_len = 0
        last_flush = time.monotonic()
        tool_calls_by_idx: Dict[int, Dict[str, Any]] = {}
        saw_tool_calls = False

        async def _flush_buf(force: bool = False) -> None:
            nonlocal pending_len, last_flush
            if not on_delta or not pending_buf or saw_tool_calls:
                return
            if force or pending_len >= 12 or (time.monotonic() - last_flush) >= 0.055:
                chunk_text = "".join(pending_buf)
                pending_buf.clear()
                pending_len = 0
                last_flush = time.monotonic()
                await on_delta(chunk_text)

        async for chunk in stream:
            if not getattr(chunk, "choices", None):
                continue
            delta = getattr(chunk.choices[0], "delta", None)
            if delta is None:
                continue

            tc_deltas = getattr(delta, "tool_calls", None)
            if tc_deltas:
                saw_tool_calls = True
                pending_buf.clear()
                pending_len = 0
                for tc_delta in tc_deltas:
                    idx = getattr(tc_delta, "index", None)
                    idx_key = int(idx) if idx is not None else len(tool_calls_by_idx)
                    entry = tool_calls_by_idx.setdefault(
                        idx_key, {"id": "", "fn_name": "", "arguments_parts": []}
                    )
                    tc_id = getattr(tc_delta, "id", None)
                    if tc_id:
                        entry["id"] = str(tc_id)
                    fn = getattr(tc_delta, "function", None)
                    if fn is not None:
                        fn_name = getattr(fn, "name", None)
                        if fn_name:
                            entry["fn_name"] += str(fn_name)
                        fn_args = getattr(fn, "arguments", None)
                        if fn_args:
                            entry["arguments_parts"].append(str(fn_args))

            delta_content = getattr(delta, "content", None)
            if delta_content:
                text = str(delta_content)
                content_parts.append(text)
                if not saw_tool_calls and on_delta:
                    pending_buf.append(text)
                    pending_len += len(text)
                    await _flush_buf(force=False)

        if not saw_tool_calls:
            await _flush_buf(force=True)

        tool_calls_out: List[Dict[str, Any]] = []
        for idx_key in sorted(tool_calls_by_idx.keys()):
            entry = tool_calls_by_idx[idx_key]
            fn_name = entry["fn_name"]
            raw_args = "".join(entry["arguments_parts"]) or "{}"
            try:
                parsed_args = json.loads(raw_args)
            except Exception:
                parsed_args = {}
            real_name = executor.resolve_real_name(fn_name)
            tool_calls_out.append(
                {
                    "id": entry["id"] or f"call_{uuid.uuid4().hex[:8]}",
                    "fn_name": fn_name,
                    "name": real_name,
                    "arguments": parsed_args,
                }
            )
        return {
            "content": "".join(content_parts),
            "tool_calls": tool_calls_out,
        }

    return _mock_plan_next_action(prompt, messages, executor)


async def _run_subagent_child(
    parent_state: RuntimeGraphState,
    child_agent_id: str,
    instruction: str,
) -> Dict[str, Any]:
    depth = int(parent_state.get("depth") or 0)
    if depth >= 2:
        return {"ok": False, "agentId": child_agent_id, "error": "MAX_DELEGATION_DEPTH_REACHED"}

    # 在 TS Core 注册子运行记录（registerOnly=True，避免循环 HTTP 派发）
    parent_metadata = parent_state.get("metadata") or {}
    child_metadata: Dict[str, Any] = {"delegatedBy": parent_state["agent_id"]}
    if parent_metadata.get("allowed_tools") is not None:
        child_metadata["allowed_tools"] = parent_metadata.get("allowed_tools")
    child_run = await mcp.api_post(
        "/api/v1/runtime/runs",
        {
            "taskId": parent_state.get("task_id"),
            "sessionId": None,
            "agentId": child_agent_id,
            "prompt": instruction,
            "parentRunId": parent_state["run_id"],
            "maxSteps": 6,
            "registerOnly": True,
            "metadata": child_metadata,
        },
    )
    child_run_id = child_run["id"]
    child_thread_id = child_run["threadId"]

    await mcp.record_run_step(
        run_id=parent_state["run_id"],
        step_type="subagent",
        tool_name="team.delegate",
        summary=f"委派子 Agent `{child_agent_id}` ({child_run_id}) 执行子任务",
        input_json={"agentId": child_agent_id, "instruction": instruction[:500]},
    )

    result_state = await execute_unified_run(
        run_id=child_run_id,
        thread_id=child_thread_id,
        agent_id=child_agent_id,
        prompt=instruction,
        task_id=parent_state.get("task_id"),
        session_id=None,
        team_id=None,
        mode="single",
        parent_run_id=parent_state["run_id"],
        max_steps=6,
        depth=depth + 1,
        metadata=child_metadata,
    )
    return {
        "ok": result_state.get("status") == "completed",
        "childRunId": child_run_id,
        "agentId": child_agent_id,
        "status": result_state.get("status"),
        "answer": (result_state.get("final_answer") or "")[:3000],
        "toolsUsed": result_state.get("tool_calls_used") or [],
    }


async def node_prepare_context(state: RuntimeGraphState) -> RuntimeGraphState:
    run_id = state["run_id"]
    await mcp.update_run_status(run_id, "running")
    overview = await registry.fetch_overview()
    team = registry.resolve_team(overview, state.get("team_id"))
    agent = registry.resolve_agent(overview, state["agent_id"])

    # 如果是 parallel_fanout 或 pipeline 团队模式，先协调各成员执行，再汇入主控上下文
    team_handoff_notes: List[str] = []
    if team and team.get("mode") in ("parallel_fanout", "pipeline") and (team.get("members") or []):
        mode = team["mode"]
        members = team["members"]
        await mcp.record_run_step(
            run_id=run_id,
            step_type="subagent",
            summary=f"启动 Agent Team `{team['name']}` ({mode} 模式，{len(members)} 名成员)",
            input_json={"teamId": team["id"], "mode": mode, "members": [m["agentId"] for m in members]},
        )

        if mode == "parallel_fanout":
            tasks = [
                _run_subagent_child(
                    state,
                    m["agentId"],
                    f"[团队并行角色：{m.get('role')}] {m.get('handoffRule', '')}\n主任务指令：{state['prompt']}",
                )
                for m in members
            ]
            reports = await asyncio.gather(*tasks)
            for m, rep in zip(members, reports):
                team_handoff_notes.append(
                    f"### 成员 `{m['agentId']}` ({m.get('role')}) 汇报（状态={rep.get('status')}）：\n{rep.get('answer', '')}"
                )
        elif mode == "pipeline":
            carry = ""
            for idx, m in enumerate(members, start=1):
                stage_prompt = (
                    f"[流水线第 {idx} 阶段 · 角色：{m.get('role')}] {m.get('handoffRule', '')}\n"
                    f"主任务指令：{state['prompt']}\n"
                    + (f"\n上一阶段交付物：\n{carry}" if carry else "")
                )
                rep = await _run_subagent_child(state, m["agentId"], stage_prompt)
                carry = rep.get("answer", "")
                team_handoff_notes.append(
                    f"### 阶段 {idx} · `{m['agentId']}` ({m.get('role')}) 交付：\n{carry}"
                )

    ctx = await assemble_seven_layer_context(
        mcp=mcp,
        agent=agent,
        prompt=state["prompt"],
        task_id=state.get("task_id"),
        session_id=state.get("session_id"),
        team=team,
        max_steps=int(state.get("max_steps") or agent.get("budget", {}).get("maxSteps", 12)),
        workspace_path=state.get("workspace_path"),
    )

    messages: List[Dict[str, Any]] = [{"role": "system", "content": ctx["system_prompt"]}]
    messages.extend(ctx["history_messages"])
    user_turn = state["prompt"]
    if team_handoff_notes:
        user_turn += (
            "\n\n---\n以下为团队成员已完成的阶段汇报，请你作为主控汇总整合，并在需要时补充工具落地或登记产物：\n\n"
            + "\n\n".join(team_handoff_notes)
        )
    messages.append({"role": "user", "content": user_turn})

    await mcp.record_run_step(
        run_id=run_id,
        step_type="thought",
        summary=f"已装配 7 层上下文（记忆 {len(ctx['memories'])} 条，Vault 文件 {len(ctx['vault_files'])} 个），进入自主推理循环",
    )

    budget = agent.get("budget") or {}
    prepared = {
        "task_vault_path": ctx["task_vault_path"],
        "messages": messages,
        "step_count": 0,
        "tool_calls_used": [],
        "max_steps": int(state.get("max_steps") or budget.get("maxSteps", 12)),
        "max_runtime_seconds": int(budget.get("maxRuntimeSeconds", 240)),
        "status": "running",
    }
    # 墙钟 epoch 可被 checkpointer 持久化，跨进程恢复仍可计算真实预算耗时。
    if not state.get("started_at"):
        prepared["started_at"] = time.time()
    return prepared


def _elapsed_seconds(state: RuntimeGraphState) -> float:
    started = state.get("started_at")
    if not started:
        return 0.0
    try:
        return max(0.0, time.time() - float(started))
    except (TypeError, ValueError):
        return 0.0


async def node_reason(state: RuntimeGraphState) -> RuntimeGraphState:
    run_id = state["run_id"]
    step_count = int(state.get("step_count") or 0)
    max_steps = int(state.get("max_steps") or 12)
    max_runtime = int(state.get("max_runtime_seconds") or 240)
    elapsed = _elapsed_seconds(state)

    # 1. 硬熔断保护（步数 / 时长）
    if step_count >= max_steps or elapsed > max_runtime:
        reason_txt = (
            f"已触及执行预算上限（步数 {step_count}/{max_steps}，耗时 {int(elapsed)}s/{max_runtime}s），"
            "已自动收敛并保存当前阶段性成果。"
        )
        await mcp.record_run_step(run_id=run_id, step_type="final", summary=reason_txt)
        return {
            "pending_tool_calls": [],
            "final_answer": reason_txt,
            "status": "completed",
        }

    # 2. 检查实时会话中断信号（Cancel / Pause / Steer）
    sig, note = await _poll_control_signal(run_id)
    messages = list(state.get("messages") or [])

    if sig == "cancel":
        await mcp.record_run_step(run_id=run_id, step_type="interrupt", summary="收到用户终止信号，立即安全退出。")
        await _clear_control_signal(run_id)
        return {
            "pending_tool_calls": [],
            "final_answer": "运行已按用户指令安全终止。",
            "status": "canceled",
        }

    if sig == "steer" and note:
        messages.append(
            {
                "role": "user",
                "content": f"[用户实时纠偏指令 · Mid-Flight Steering]: {note}",
            }
        )
        await mcp.record_run_step(
            run_id=run_id,
            step_type="resume",
            summary=f"收到用户实时纠偏指令并已注入推理流：{note[:120]}",
            input_json={"steeringNote": note},
        )
        await _clear_control_signal(run_id)

    if sig == "pause":
        await mcp.record_run_step(
            run_id=run_id,
            step_type="interrupt",
            summary="收到用户暂停信号，已保存 LangGraph Checkpointer 断点，等待恢复。",
        )
        await mcp.update_run_status(run_id, "paused", clear_control_signal=True)
        _LOCAL_SIGNALS.pop(run_id, None)
        return {
            "messages": messages,
            "interrupt_kind": "user_pause",
            "status": "paused",
        }

    # 3. 装配最新注册表与工具池（热生效）
    overview = await registry.fetch_overview()
    team = registry.resolve_team(overview, state.get("team_id"))
    agent = registry.resolve_agent(overview, state["agent_id"])
    allowed_delegates = list(agent.get("canDelegateTo") or [])
    if team:
        for m in team.get("members") or []:
            if m.get("agentId") and m["agentId"] not in allowed_delegates:
                allowed_delegates.append(m["agentId"])

    executor = RuntimeToolExecutor(
        mcp=mcp,
        overview=overview,
        agent=agent,
        run_id=run_id,
        task_id=state.get("task_id"),
        task_vault_path=state.get("task_vault_path") or "",
        allowed_delegates=allowed_delegates,
        allowed_tools=_allowed_tools_from_state(state),
    )

    session_id = state.get("session_id")
    stream_to_session = bool(session_id and not state.get("parent_run_id"))
    emitted_any_delta = False

    async def _on_delta(chunk_text: str) -> None:
        nonlocal emitted_any_delta
        if not stream_to_session or not session_id or not chunk_text:
            return
        emitted_any_delta = True
        await mcp.emit_run_delta(run_id, session_id, chunk_text)

    t0 = time.monotonic()
    llm_out = await _call_llm_step(
        messages,
        executor,
        state["prompt"],
        on_delta=_on_delta if stream_to_session else None,
    )
    dur_ms = int((time.monotonic() - t0) * 1000)

    content = llm_out.get("content") or ""
    tool_calls = llm_out.get("tool_calls") or []

    if tool_calls:
        if emitted_any_delta and session_id:
            await mcp.emit_run_delta_reset(run_id, session_id)
        # 构造标准 assistant tool_calls 消息
        assistant_msg: Dict[str, Any] = {
            "role": "assistant",
            "content": content or None,
            "tool_calls": [
                {
                    "id": tc["id"],
                    "type": "function",
                    "function": {
                        "name": tc.get("fn_name") or tc["name"].replace(".", "__"),
                        "arguments": json.dumps(tc.get("arguments") or {}, ensure_ascii=False),
                    },
                }
                for tc in tool_calls
            ],
        }
        messages.append(assistant_msg)
        tool_names = [tc["name"] for tc in tool_calls]
        await mcp.record_run_step(
            run_id=run_id,
            step_type="thought",
            summary=content[:180] if content else f"计划调用工具：{', '.join(tool_names)}",
            output_json={"plannedTools": tool_names},
            duration_ms=dur_ms,
        )

        # 检查是否包含需要 R2/R3 人类拍板审批的高风险工具
        risky_calls = []
        for tc in tool_calls:
            need_apr, risk = executor.requires_approval(tc["name"])
            if need_apr:
                risky_calls.append({"name": tc["name"], "riskLevel": risk, "arguments": tc.get("arguments") or {}})

        if risky_calls:
            risk_top = "R3" if any(r["riskLevel"] == "R3" for r in risky_calls) else "R2"
            apr_args: Dict[str, Any] = {
                "workerThreadId": state["thread_id"],
                "capability": risky_calls[0]["name"],
                "riskLevel": risk_top,
                "targetType": "task" if state.get("task_id") else "agent_run",
                "targetId": state.get("task_id") or run_id,
                "title": f"[{risk_top} 工具执行审批] {risky_calls[0]['name']}",
                "cardSchema": {
                    "summary": f"Agent `{agent.get('name')}` 请求执行高风险工具 `{', '.join(r['name'] for r in risky_calls)}`。\n参数摘要：`{json.dumps(risky_calls, ensure_ascii=False)[:400]}`",
                    "options": [
                        {"id": "approve_exec", "title": "批准执行该工具调用", "desc": "恢复 Checkpointer 原地执行"},
                    ],
                },
                "paramsSnapshot": {"runId": run_id, "toolCalls": risky_calls},
            }
            if state.get("session_id"):
                apr_args["sessionId"] = state["session_id"]
            apr = await mcp.call_tool(
                "workbench.approvals.submit_proposal",
                apr_args,
                idempotency_key=f"rt_apr_{run_id}_{step_count}",
            )
            await mcp.record_run_step(
                run_id=run_id,
                step_type="interrupt",
                tool_name=risky_calls[0]["name"],
                summary=f"命中 {risk_top} 风险闸门，已提交审批卡片 ({apr['id']}) 并挂起等待确认。",
                input_json={"approvalId": apr["id"], "riskyCalls": risky_calls},
            )
            await mcp.update_run_status(run_id, "waiting_approval")
            return {
                "messages": messages,
                "pending_tool_calls": tool_calls,
                "step_count": step_count + 1,
                "interrupt_kind": "tool_approval",
                "approval_id": apr["id"],
                "status": "waiting_approval",
            }

        return {
            "messages": messages,
            "pending_tool_calls": tool_calls,
            "step_count": step_count + 1,
            "interrupt_kind": None,
            "status": "running",
        }

    # 无工具调用 -> 得出最终回答
    messages.append({"role": "assistant", "content": content})
    await mcp.record_run_step(
        run_id=run_id,
        step_type="final",
        summary=content[:240] or "任务执行完毕",
        duration_ms=dur_ms,
    )
    return {
        "messages": messages,
        "pending_tool_calls": [],
        "step_count": step_count + 1,
        "final_answer": content,
        "interrupt_kind": None,
        "status": "completed",
    }


def undefined_none() -> Optional[str]:
    return None


def route_after_reason(state: RuntimeGraphState) -> str:
    st = state.get("status")
    if st in ("completed", "canceled", "failed"):
        return "finalize"
    if state.get("interrupt_kind") in ("user_pause", "tool_approval"):
        return "wait_interrupt"
    if state.get("pending_tool_calls"):
        return "execute_tools"
    return "finalize"


async def node_wait_interrupt(state: RuntimeGraphState) -> RuntimeGraphState:
    """
    无状态挂起节点：由 LangGraph AsyncSqliteSaver 将完整推理上下文落盘并释放进程资源；
    无论是用户点击「暂停后恢复」还是「审批卡片确认」，均可秒级原地恢复执行。
    """
    resume_payload = interrupt(
        {
            "run_id": state["run_id"],
            "kind": state.get("interrupt_kind"),
            "approval_id": state.get("approval_id"),
        }
    )
    run_id = state["run_id"]
    messages = list(state.get("messages") or [])
    steering = str((resume_payload or {}).get("steering_note") or "").strip()
    decision = str((resume_payload or {}).get("decision") or "approved")

    await mcp.update_run_status(run_id, "running", clear_control_signal=True)

    if state.get("interrupt_kind") == "user_pause":
        if steering:
            messages.append({"role": "user", "content": f"[断点恢复附加指令]: {steering}"})
        await mcp.record_run_step(
            run_id=run_id,
            step_type="resume",
            summary=f"已从 Checkpointer 断点恢复执行" + (f"（附纠偏：{steering[:100]}）" if steering else ""),
        )
        return {
            "messages": messages,
            "interrupt_kind": None,
            "resume_payload": resume_payload,
            "status": "running",
        }

    # tool_approval 恢复
    comment = str(((resume_payload or {}).get("user_decision") or {}).get("comment") or "").strip()
    if decision == "rejected":
        # 拒绝工具执行：向模型回传拒绝结果，让模型据此调整而非硬中断崩溃
        for tc in state.get("pending_tool_calls") or []:
            messages.append(
                {
                    "role": "tool",
                    "tool_call_id": tc["id"],
                    "name": tc.get("fn_name") or tc["name"],
                    "content": json.dumps(
                        {"ok": False, "rejectedByUser": True, "comment": comment or "用户驳回了该高风险操作"},
                        ensure_ascii=False,
                    ),
                }
            )
        await mcp.record_run_step(
            run_id=run_id,
            step_type="resume",
            summary=f"用户驳回了高风险工具执行（{comment or '无备注'}），已反馈给 Agent 调整方案。",
        )
        return {
            "messages": messages,
            "pending_tool_calls": [],
            "interrupt_kind": None,
            "resume_payload": resume_payload,
            "status": "running",
        }

    note_after_tools = steering or comment
    await mcp.record_run_step(
        run_id=run_id,
        step_type="resume",
        summary="用户已批准高风险工具调用，正在原地恢复执行。"
        + (f"（附加意见：{note_after_tools[:80]}）" if note_after_tools else ""),
    )
    return {
        "messages": messages,
        "interrupt_kind": None,
        "resume_payload": resume_payload,
        "deferred_steering_note": note_after_tools or None,
        "status": "running",
    }


def route_after_interrupt(state: RuntimeGraphState) -> str:
    if state.get("pending_tool_calls"):
        return "execute_tools"
    return "reason"


async def node_execute_tools(state: RuntimeGraphState) -> RuntimeGraphState:
    run_id = state["run_id"]
    overview = await registry.fetch_overview()
    team = registry.resolve_team(overview, state.get("team_id"))
    agent = registry.resolve_agent(overview, state["agent_id"])
    allowed_delegates = list(agent.get("canDelegateTo") or [])
    if team:
        for m in team.get("members") or []:
            if m.get("agentId") and m["agentId"] not in allowed_delegates:
                allowed_delegates.append(m["agentId"])

    async def _delegate(target_agent: str, instr: str) -> Dict[str, Any]:
        return await _run_subagent_child(state, target_agent, instr)

    executor = RuntimeToolExecutor(
        mcp=mcp,
        overview=overview,
        agent=agent,
        run_id=run_id,
        task_id=state.get("task_id"),
        task_vault_path=state.get("task_vault_path") or "",
        delegate_fn=_delegate,
        allowed_delegates=allowed_delegates,
        allowed_tools=_allowed_tools_from_state(state),
    )

    messages = list(state.get("messages") or [])
    used = list(state.get("tool_calls_used") or [])

    for tc in state.get("pending_tool_calls") or []:
        # 每执行一个工具前检查是否被取消
        sig, _ = await _poll_control_signal(run_id)
        if sig == "cancel":
            await mcp.record_run_step(run_id=run_id, step_type="interrupt", summary="工具执行阶段收到终止信号，已中断剩余调用。")
            await _clear_control_signal(run_id)
            return {
                "messages": messages,
                "pending_tool_calls": [],
                "tool_calls_used": used,
                "final_answer": "运行已被用户中途终止。",
                "status": "canceled",
            }

        real_name = tc["name"]
        args = tc.get("arguments") or {}
        used.append(real_name)

        await mcp.record_run_step(
            run_id=run_id,
            step_type="tool_call",
            tool_name=real_name,
            summary=f"调用工具 `{real_name}`",
            input_json=args,
        )

        t0 = time.monotonic()
        try:
            result = await executor.execute(real_name, args)
            dur_ms = int((time.monotonic() - t0) * 1000)
            result_str = json.dumps(result, ensure_ascii=False)
            await mcp.record_run_step(
                run_id=run_id,
                step_type="tool_result",
                tool_name=real_name,
                summary=f"工具 `{real_name}` 执行成功（{dur_ms}ms）",
                output_json=result if len(result_str) < 4000 else {"preview": result_str[:3800]},
                duration_ms=dur_ms,
            )
        except Exception as exc:
            dur_ms = int((time.monotonic() - t0) * 1000)
            result = {"ok": False, "error": str(exc)}
            result_str = json.dumps(result, ensure_ascii=False)
            await mcp.record_run_step(
                run_id=run_id,
                step_type="error",
                tool_name=real_name,
                summary=f"工具 `{real_name}` 执行失败：{str(exc)[:180]}",
                output_json=result,
                duration_ms=dur_ms,
            )

        messages.append(
            {
                "role": "tool",
                "tool_call_id": tc["id"],
                "name": tc.get("fn_name") or real_name.replace(".", "__"),
                "content": result_str[:6000],
            }
        )

    deferred_note = (state.get("deferred_steering_note") or "").strip()
    if deferred_note:
        messages.append({"role": "user", "content": f"[审批通过附加意见]: {deferred_note}"})

    return {
        "messages": messages,
        "pending_tool_calls": [],
        "tool_calls_used": used,
        "deferred_steering_note": None,
        "status": "running",
    }


def route_after_tools(state: RuntimeGraphState) -> str:
    if state.get("status") in ("canceled", "failed", "completed"):
        return "finalize"
    return "reason"


async def node_finalize(state: RuntimeGraphState) -> RuntimeGraphState:
    run_id = state["run_id"]
    final_status = state.get("status") or "completed"
    if final_status not in ("completed", "canceled", "failed"):
        final_status = "completed"
    answer = state.get("final_answer") or "执行已结束。"
    tools_used = state.get("tool_calls_used") or []

    # 如果绑定了会话，写回 assistant 消息（兼容 M1-A `channel: deep_worker` 与前端工具徽章展示）
    if state.get("session_id") and not state.get("parent_run_id"):
        try:
            await mcp.call_tool(
                "workbench.sessions.append_message",
                {
                    "sessionId": state["session_id"],
                    "role": "assistant",
                    "content": answer,
                    "meta": {
                        "channel": "deep_worker",
                        "runId": run_id,
                        "agentId": state.get("agent_id"),
                        "teamId": state.get("team_id"),
                        "toolsUsed": tools_used,
                        "status": final_status,
                    },
                },
                idempotency_key=f"rt_msg_{run_id}",
            )
        except Exception:
            pass

    await mcp.update_run_status(
        run_id=run_id,
        status=final_status,
        summary=answer[:500],
        error_message=state.get("error_message"),
        clear_control_signal=True,
        meta_patch={"toolsUsed": tools_used},
    )
    _LOCAL_SIGNALS.pop(run_id, None)
    return {"status": final_status, "final_answer": answer}


def init_unified_runtime_graph(checkpointer: Any) -> None:
    global _compiled_runtime_graph
    builder = StateGraph(RuntimeGraphState)
    builder.add_node("prepare_context", node_prepare_context)
    builder.add_node("reason", node_reason)
    builder.add_node("wait_interrupt", node_wait_interrupt)
    builder.add_node("execute_tools", node_execute_tools)
    builder.add_node("finalize", node_finalize)

    builder.add_edge(START, "prepare_context")
    builder.add_edge("prepare_context", "reason")
    builder.add_conditional_edges(
        "reason",
        route_after_reason,
        {
            "execute_tools": "execute_tools",
            "wait_interrupt": "wait_interrupt",
            "finalize": "finalize",
        },
    )
    builder.add_conditional_edges(
        "wait_interrupt",
        route_after_interrupt,
        {
            "execute_tools": "execute_tools",
            "reason": "reason",
        },
    )
    builder.add_conditional_edges(
        "execute_tools",
        route_after_tools,
        {
            "reason": "reason",
            "finalize": "finalize",
        },
    )
    builder.add_edge("finalize", END)

    _compiled_runtime_graph = builder.compile(checkpointer=checkpointer)


async def execute_unified_run(
    run_id: str,
    thread_id: str,
    agent_id: str,
    prompt: str,
    task_id: Optional[str] = None,
    session_id: Optional[str] = None,
    team_id: Optional[str] = None,
    mode: str = "single",
    parent_run_id: Optional[str] = None,
    max_steps: int = 12,
    depth: int = 0,
    workspace_path: Optional[str] = None,
    metadata: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    if _compiled_runtime_graph is None:
        raise RuntimeError("unified_runtime_graph not initialized")
    cfg = {"configurable": {"thread_id": thread_id}}
    try:
        return await _compiled_runtime_graph.ainvoke(
            {
                "run_id": run_id,
                "thread_id": thread_id,
                "parent_run_id": parent_run_id,
                "session_id": session_id,
                "task_id": task_id,
                "workspace_path": workspace_path,
                "agent_id": agent_id,
                "team_id": team_id,
                "mode": mode,
                "prompt": prompt,
                "max_steps": max_steps,
                "depth": depth,
                "metadata": metadata or {},
            },
            config=cfg,
        )
    except Exception as exc:
        await mcp.record_run_step(
            run_id=run_id,
            step_type="error",
            summary=f"运行时异常：{str(exc)[:220]}",
        )
        await mcp.update_run_status(
            run_id=run_id,
            status="failed",
            error_message=str(exc)[:400],
            clear_control_signal=True,
        )
        raise


async def resume_unified_run(thread_id: str, resume_payload: Dict[str, Any]) -> Dict[str, Any]:
    if _compiled_runtime_graph is None:
        raise RuntimeError("unified_runtime_graph not initialized")
    cfg = {"configurable": {"thread_id": thread_id}}
    try:
        return await _compiled_runtime_graph.ainvoke(Command(resume=resume_payload), config=cfg)
    except Exception as exc:
        run_id = str(resume_payload.get("run_id") or thread_id.removeprefix("rt_"))
        await mcp.update_run_status(
            run_id=run_id,
            status="failed",
            error_message=f"断点恢复异常: {str(exc)[:300]}",
            clear_control_signal=True,
        )
        raise
