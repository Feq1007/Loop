import uuid
from typing import Any, Dict, Optional
import httpx
from .config import TS_CORE_URL, AUTH_TOKEN, INTERNAL_SECRET
from .http_client import http_client_scope


class WorkbenchMcpClient:
    """
    严格边界：Python AI Worker 不直接读写 workbench.db，
    所有业务查询与状态变更必须经由 TS Core 的 Workbench MCP Server 完成。
    """

    def __init__(self) -> None:
        self.headers: Dict[str, str] = {
            "Content-Type": "application/json",
            "X-Internal-Secret": INTERNAL_SECRET,
        }
        if AUTH_TOKEN:
            self.headers["Authorization"] = f"Bearer {AUTH_TOKEN}"

    async def read_resource(self, uri: str) -> Any:
        async with httpx.AsyncClient(timeout=15.0, trust_env=False) as client:
            resp = await client.get(
                f"{TS_CORE_URL}/mcp/resources",
                params={"uri": uri},
                headers=self.headers,
            )
            resp.raise_for_status()
            return resp.json()["data"]

    async def call_tool(
        self,
        name: str,
        arguments: Dict[str, Any],
        idempotency_key: Optional[str] = None,
    ) -> Any:
        payload = dict(arguments)
        if idempotency_key:
            payload["idempotencyKey"] = idempotency_key
        elif "idempotencyKey" not in payload:
            payload["idempotencyKey"] = f"py_{uuid.uuid4().hex[:12]}"

        async with httpx.AsyncClient(timeout=20.0, trust_env=False) as client:
            resp = await client.post(
                f"{TS_CORE_URL}/mcp/tools/{name}",
                json=payload,
                headers=self.headers,
            )
            resp.raise_for_status()
            body = resp.json()
            if not body.get("ok"):
                raise RuntimeError(f"MCP tool {name} failed: {body.get('error')}")
            return body["data"]

    async def emit_progress(self, event_type: str, data: Dict[str, Any]) -> None:
        try:
            async with http_client_scope(timeout=5.0, trust_env=False) as client:
                await client.post(
                    f"{TS_CORE_URL}/api/v1/internal/worker-event",
                    json={"type": event_type, "data": data},
                    headers=self.headers,
                )
        except Exception:
            pass

    async def emit_run_delta(self, run_id: str, session_id: str, text: str) -> None:
        if not text:
            return
        try:
            async with http_client_scope(timeout=3.0, trust_env=False) as client:
                await client.post(
                    f"{TS_CORE_URL}/api/v1/internal/worker-event",
                    json={
                        "type": "run.delta",
                        "data": {"runId": run_id, "sessionId": session_id, "text": text},
                    },
                    headers=self.headers,
                )
        except Exception:
            pass

    async def emit_run_delta_reset(self, run_id: str, session_id: str) -> None:
        try:
            async with http_client_scope(timeout=3.0, trust_env=False) as client:
                await client.post(
                    f"{TS_CORE_URL}/api/v1/internal/worker-event",
                    json={
                        "type": "run.delta_reset",
                        "data": {"runId": run_id, "sessionId": session_id},
                    },
                    headers=self.headers,
                )
        except Exception:
            pass

    async def api_get(self, path: str, params: Optional[Dict[str, Any]] = None) -> Any:
        async with httpx.AsyncClient(timeout=15.0, trust_env=False) as client:
            resp = await client.get(
                f"{TS_CORE_URL}{path}",
                params=params,
                headers=self.headers,
            )
            resp.raise_for_status()
            body = resp.json()
            return body["data"] if isinstance(body, dict) and "data" in body else body

    async def api_post(self, path: str, payload: Dict[str, Any]) -> Any:
        async with httpx.AsyncClient(timeout=20.0, trust_env=False) as client:
            resp = await client.post(
                f"{TS_CORE_URL}{path}",
                json=payload,
                headers=self.headers,
            )
            resp.raise_for_status()
            body = resp.json()
            return body["data"] if isinstance(body, dict) and "data" in body else body

    async def list_mcp_tools(self) -> Any:
        async with httpx.AsyncClient(timeout=15.0, trust_env=False) as client:
            resp = await client.get(f"{TS_CORE_URL}/mcp/tools", headers=self.headers)
            resp.raise_for_status()
            return resp.json().get("tools", [])

    async def record_run_step(
        self,
        run_id: str,
        step_type: str,
        summary: str,
        tool_name: Optional[str] = None,
        input_json: Optional[Dict[str, Any]] = None,
        output_json: Optional[Dict[str, Any]] = None,
        duration_ms: Optional[int] = None,
        step_no: Optional[int] = None,
    ) -> Any:
        try:
            return await self.api_post(
                f"/api/v1/internal/runtime/runs/{run_id}/steps",
                {
                    "stepType": step_type,
                    "summary": summary,
                    "toolName": tool_name,
                    "inputJson": input_json,
                    "outputJson": output_json,
                    "durationMs": duration_ms,
                    "stepNo": step_no,
                },
            )
        except Exception:
            return None

    async def update_run_status(
        self,
        run_id: str,
        status: str,
        summary: Optional[str] = None,
        error_message: Optional[str] = None,
        clear_control_signal: bool = False,
        meta_patch: Optional[Dict[str, Any]] = None,
    ) -> Any:
        payload: Dict[str, Any] = {
            "status": status,
            "clearControlSignal": clear_control_signal,
        }
        if summary is not None:
            payload["summary"] = summary
        if error_message is not None:
            payload["errorMessage"] = error_message
        if meta_patch is not None:
            payload["metaPatch"] = meta_patch
        try:
            return await self.api_post(
                f"/api/v1/internal/runtime/runs/{run_id}/status",
                payload,
            )
        except Exception:
            return None

    async def get_run_control(self, run_id: str) -> Dict[str, Any]:
        try:
            data = await self.api_get(f"/api/v1/internal/runtime/runs/{run_id}/control")
            return data if isinstance(data, dict) else {}
        except Exception:
            return {}
