import hmac
from contextlib import asynccontextmanager
from typing import Any, Dict, Optional

from fastapi import FastAPI, BackgroundTasks, Request
from fastapi.responses import JSONResponse
from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver
from pydantic import BaseModel

from .config import CHECKPOINT_DB_PATH, INTERNAL_SECRET, LLM_MODE, TS_CORE_URL
from .http_client import close_http_clients
from .parse import execute_content_parse_job
from .runtime.engine import (
    execute_unified_run,
    init_unified_runtime_graph,
    resume_unified_run,
    set_local_interrupt_signal,
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    async with AsyncSqliteSaver.from_conn_string(str(CHECKPOINT_DB_PATH)) as checkpointer:
        init_unified_runtime_graph(checkpointer)
        try:
            yield
        finally:
            await close_http_clients()


app = FastAPI(
    title="WorkPlatform v3 Python AI Worker",
    version="3.6.0-runtime",
    lifespan=lifespan,
)


@app.middleware("http")
async def require_internal_secret(request: Request, call_next):
    """除 /health 外，全部 Worker 端点要求 Core/受信调用方提供 X-Internal-Secret。"""
    if request.url.path == "/health":
        return await call_next(request)
    provided = request.headers.get("x-internal-secret", "")
    if not INTERNAL_SECRET or not hmac.compare_digest(provided, INTERNAL_SECRET):
        return JSONResponse(status_code=401, content={"ok": False, "error": "UNAUTHORIZED"})
    return await call_next(request)


class ExecuteJobRequest(BaseModel):
    job_id: str
    task_id: Optional[str] = None
    job_type: str
    params: Dict[str, Any] = {}


class UnifiedRuntimeRunRequest(BaseModel):
    run_id: str
    thread_id: str
    parent_run_id: Optional[str] = None
    session_id: Optional[str] = None
    task_id: Optional[str] = None
    agent_id: str = "general_executor_agent"
    team_id: Optional[str] = None
    mode: str = "single"
    prompt: str
    max_steps: int = 12
    metadata: Dict[str, Any] = {}
    workspace_path: Optional[str] = None


class RuntimeInterruptRequest(BaseModel):
    signal: str = "pause"
    steering_note: str = ""


class RuntimeResumeRequest(BaseModel):
    run_id: Optional[str] = None
    approval_id: Optional[str] = None
    steering_note: str = ""
    decision: str = "approved"
    user_decision: Dict[str, Any] = {}


@app.get("/health")
async def health():
    return {
        "ok": True,
        "service": "workplatform-v3-ai-worker",
        "version": "3.6.0-runtime",
        "llmMode": LLM_MODE,
        "tsCoreUrl": TS_CORE_URL,
        "checkpointDb": str(CHECKPOINT_DB_PATH),
        "unifiedRuntime": True,
    }


@app.post("/jobs/execute")
async def execute_job(req: ExecuteJobRequest, background_tasks: BackgroundTasks):
    if req.job_type == "content.parse":
        background_tasks.add_task(
            execute_content_parse_job,
            req.job_id,
            req.task_id or "",
            req.params,
        )
        return {"ok": True, "job_id": req.job_id, "status": "accepted"}
    return {"ok": False, "error": f"Unsupported job_type: {req.job_type}"}


# ==========================================
# Unified Agentic Runtime Infrastructure Endpoints
# ==========================================

@app.post("/runtime/runs")
async def start_unified_runtime_run(
    req: UnifiedRuntimeRunRequest, background_tasks: BackgroundTasks
):
    background_tasks.add_task(
        execute_unified_run,
        req.run_id,
        req.thread_id,
        req.agent_id,
        req.prompt,
        req.task_id,
        req.session_id,
        req.team_id,
        req.mode,
        req.parent_run_id,
        req.max_steps,
        workspace_path=req.workspace_path,
        metadata=req.metadata,
    )
    return {
        "ok": True,
        "run_id": req.run_id,
        "thread_id": req.thread_id,
        "status": "queued",
    }


@app.post("/runtime/runs/{run_id}/interrupt")
async def interrupt_unified_runtime_run(run_id: str, req: RuntimeInterruptRequest):
    set_local_interrupt_signal(run_id, req.signal, req.steering_note)
    return {"ok": True, "run_id": run_id, "signal": req.signal}


@app.post("/runtime/runs/{thread_id}/resume")
async def resume_unified_runtime_run(
    thread_id: str, req: RuntimeResumeRequest, background_tasks: BackgroundTasks
):
    background_tasks.add_task(
        resume_unified_run,
        thread_id,
        req.model_dump(),
    )
    return {"ok": True, "thread_id": thread_id, "status": "resuming"}
