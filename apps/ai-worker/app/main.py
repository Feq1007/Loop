import hmac
import uuid
from contextlib import asynccontextmanager
from typing import Any, Dict, Optional
from fastapi import FastAPI, BackgroundTasks, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver

from .config import CHECKPOINT_DB_PATH, INTERNAL_SECRET, LLM_MODE, TS_CORE_URL
from .graphs.video_prep_graph import (
    init_video_prep_graph,
    start_video_prep_run,
    resume_video_prep_run,
)
from .graphs.dev_sandbox_graph import (
    init_dev_sandbox_graph,
    start_dev_sandbox_run,
    resume_dev_sandbox_run,
)
from .graphs.review_analyst_graph import run_action_review_analysis
from .graphs.idea_brainstorm_graph import run_idea_brainstorm
from .graphs.memory_distiller import distill_post_mortem_memory
from .media_runner import execute_video_breakdown_job
from .parse import execute_content_parse_job
from .runtime.engine import (
    init_unified_runtime_graph,
    execute_unified_run,
    resume_unified_run,
    set_local_interrupt_signal,
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    async with AsyncSqliteSaver.from_conn_string(str(CHECKPOINT_DB_PATH)) as checkpointer:
        init_video_prep_graph(checkpointer)
        init_dev_sandbox_graph(checkpointer)
        init_unified_runtime_graph(checkpointer)
        yield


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


class StartRunRequest(BaseModel):
    task_id: str
    agent_profile: str = "video_prep_agent"
    plugin_id: str = "video-studio"
    breakdown_job_id: Optional[str] = None


class ResumeRunRequest(BaseModel):
    approval_id: str
    decision: str
    user_decision: Dict[str, Any] = {}


class BrainstormRequest(BaseModel):
    session_id: str
    task_id: str
    user_prompt: str


class ExecuteJobRequest(BaseModel):
    job_id: str
    task_id: Optional[str] = None
    job_type: str
    params: Dict[str, Any] = {}


class DistillMemoryRequest(BaseModel):
    task_id: str
    category_dir: str
    closure_summary: str


class DevAgentRequest(BaseModel):
    task_id: str
    plugin_id: str = "dev-studio"


class ReviewAnalystRequest(BaseModel):
    startDate: Optional[str] = None
    endDate: Optional[str] = None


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


@app.post("/runs")
async def start_run(req: StartRunRequest, background_tasks: BackgroundTasks):
    thread_id = f"thr_{req.task_id}_{uuid.uuid4().hex[:6]}"
    background_tasks.add_task(
        start_video_prep_run,
        req.task_id,
        thread_id,
        req.plugin_id,
        req.agent_profile,
        req.breakdown_job_id,
    )
    return {"ok": True, "thread_id": thread_id, "status": "queued"}


@app.post("/runs/{thread_id}/resume")
async def resume_run(
    thread_id: str, req: ResumeRunRequest, background_tasks: BackgroundTasks
):
    background_tasks.add_task(
        resume_video_prep_run,
        thread_id,
        req.model_dump(),
    )
    return {"ok": True, "thread_id": thread_id, "status": "resuming"}


@app.post("/runs/dev-agent")
async def start_dev_agent(req: DevAgentRequest, background_tasks: BackgroundTasks):
    thread_id = f"dev_{req.task_id}_{uuid.uuid4().hex[:6]}"
    background_tasks.add_task(
        start_dev_sandbox_run,
        req.task_id,
        thread_id,
        req.plugin_id,
    )
    return {"ok": True, "thread_id": thread_id, "status": "queued"}


@app.post("/runs/dev-agent/{thread_id}/resume")
async def resume_dev_agent(
    thread_id: str, req: ResumeRunRequest, background_tasks: BackgroundTasks
):
    background_tasks.add_task(
        resume_dev_sandbox_run,
        thread_id,
        req.model_dump(),
    )
    return {"ok": True, "thread_id": thread_id, "status": "resuming"}


@app.post("/runs/review-analyst")
async def review_analyst(req: ReviewAnalystRequest):
    out = await run_action_review_analysis(req.startDate, req.endDate)
    return {"ok": True, **out}


@app.post("/runs/idea-brainstorm")
async def idea_brainstorm(req: BrainstormRequest, background_tasks: BackgroundTasks):
    background_tasks.add_task(
        run_idea_brainstorm,
        req.session_id,
        req.task_id,
        req.user_prompt,
    )
    return {"ok": True, "status": "brainstorming"}


@app.post("/jobs/execute")
async def execute_job(req: ExecuteJobRequest, background_tasks: BackgroundTasks):
    if req.job_type == "video.download_breakdown":
        background_tasks.add_task(
            execute_video_breakdown_job,
            req.job_id,
            req.task_id or "",
            req.params,
        )
        return {"ok": True, "job_id": req.job_id, "status": "accepted"}
    if req.job_type == "content.parse":
        background_tasks.add_task(
            execute_content_parse_job,
            req.job_id,
            req.task_id or "",
            req.params,
        )
        return {"ok": True, "job_id": req.job_id, "status": "accepted"}
    return {"ok": False, "error": f"Unsupported job_type: {req.job_type}"}


@app.post("/runs/distill-memory")
async def distill_memory(req: DistillMemoryRequest, background_tasks: BackgroundTasks):
    background_tasks.add_task(
        distill_post_mortem_memory,
        req.task_id,
        req.category_dir,
        req.closure_summary,
    )
    return {"ok": True, "status": "scheduled"}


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
