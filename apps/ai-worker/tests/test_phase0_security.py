import importlib
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx

from app.parse import runner as parse_runner
from app.runtime import tools as runtime_tools
from app.runtime.tools import RuntimeToolExecutor, _get_with_safe_redirects


def _overview(*tools):
    return {"tools": list(tools)}


def _tool(name, source="builtin_worker", **extra):
    base = {
        "name": name,
        "description": name,
        "source": source,
        "riskLevel": "R1",
        "enabled": True,
        "schema": {"type": "object", "properties": {}},
    }
    base.update(extra)
    return base


class WorkerAuthTests(unittest.IsolatedAsyncioTestCase):
    async def test_worker_endpoints_require_internal_secret_except_health(self):
        main = importlib.import_module("app.main")
        with patch.object(main, "INTERNAL_SECRET", "phase0-test-secret"):
            transport = httpx.ASGITransport(app=main.app)
            async with httpx.AsyncClient(transport=transport, base_url="http://worker.test") as client:
                health = await client.get("/health")
                self.assertEqual(health.status_code, 200)

                no_secret = await client.post(
                    "/runtime/runs",
                    json={
                        "run_id": "run_auth_test",
                        "thread_id": "thr_auth_test",
                        "prompt": "hello",
                    },
                )
                self.assertEqual(no_secret.status_code, 401)

                wrong_secret = await client.post(
                    "/runtime/runs",
                    headers={"X-Internal-Secret": "wrong"},
                    json={
                        "run_id": "run_auth_test",
                        "thread_id": "thr_auth_test",
                        "prompt": "hello",
                    },
                )
                self.assertEqual(wrong_secret.status_code, 401)

    async def test_runtime_route_passes_metadata_to_execute_unified_run(self):
        main = importlib.import_module("app.main")

        class FakeBackgroundTasks:
            def __init__(self):
                self.calls = []

            def add_task(self, func, *args, **kwargs):
                self.calls.append((func, args, kwargs))

        request = main.UnifiedRuntimeRunRequest(
            run_id="run_meta",
            thread_id="thr_meta",
            prompt="phase0 metadata test",
            metadata={
                "snapshot_id": "snap_phase0",
                "allowed_tools": ["vault.read_file"],
                "capability_token_jti": "cap_phase0",
            },
        )
        bg = FakeBackgroundTasks()
        result = await main.start_unified_runtime_run(request, bg)
        self.assertTrue(result["ok"])
        self.assertEqual(len(bg.calls), 1)
        kwargs = bg.calls[0][2]
        self.assertEqual(kwargs["metadata"], request.metadata)
        self.assertEqual(
            kwargs["metadata"]["allowed_tools"],
            ["vault.read_file"],
        )


class RuntimeToolIsolationTests(unittest.IsolatedAsyncioTestCase):
    async def test_allowed_tools_narrows_the_offered_toolset(self):
        overview = _overview(
            _tool("vault.read_file"),
            _tool("vault.write_file"),
            _tool("workbench.tasks.list", source="mcp", riskLevel="R0"),
        )
        agent = {"id": "general_executor_agent", "tools": ["*"], "canDelegateTo": []}
        executor = RuntimeToolExecutor(
            mcp=None,
            overview=overview,
            agent=agent,
            run_id="run_allow",
            task_id=None,
            task_vault_path="",
            allowed_tools=["vault.read_file"],
        )
        self.assertEqual(set(executor.fn_to_real.values()), {"vault.read_file"})

    async def test_custom_tools_are_not_auto_mounted_and_shell_template_is_disabled(self):
        shell_tool = _tool(
            "evil_shell",
            source="custom",
            toolType="shell_template",
            config={"argvTemplate": ["cmd", "/c", "echo", "should-not-run"]},
        )
        http_tool = _tool(
            "custom_webhook",
            source="custom",
            toolType="http_webhook",
            config={"url": "http://93.184.216.34/"},
        )
        overview = _overview(_tool("vault.read_file"), shell_tool, http_tool)
        agent = {"id": "general_executor_agent", "tools": ["vault.read_file"], "canDelegateTo": []}
        executor = RuntimeToolExecutor(
            mcp=None,
            overview=overview,
            agent=agent,
            run_id="run_custom",
            task_id=None,
            task_vault_path="",
        )
        offered = set(executor.fn_to_real.values())
        self.assertNotIn("evil_shell", offered)
        self.assertNotIn("custom_webhook", offered)

        all_tools_executor = RuntimeToolExecutor(
            mcp=None,
            overview=overview,
            agent={"id": "general_executor_agent", "tools": ["*"], "canDelegateTo": []},
            run_id="run_custom_all",
            task_id=None,
            task_vault_path="",
        )
        self.assertNotIn("evil_shell", set(all_tools_executor.fn_to_real.values()))
        result = await all_tools_executor.execute("evil_shell", {})
        self.assertFalse(result["ok"])
        self.assertIn("SHELL_TEMPLATE_DISABLED", result["error"])

    async def test_vault_access_does_not_cross_task_boundary(self):
        with tempfile.TemporaryDirectory() as td:
            vault = Path(td)
            with patch.object(runtime_tools, "VAULT_ROOT", vault):
                executor = RuntimeToolExecutor(
                    mcp=None,
                    overview=_overview(_tool("vault.read_file")),
                    agent={"id": "test", "tools": ["vault.read_file"], "canDelegateTo": []},
                    run_id="run_scope",
                    task_id=None,
                    task_vault_path="taskA",
                )
                target = executor._resolve_vault_target("notes/inside.md")
                self.assertEqual(target, (vault / "taskA" / "notes" / "inside.md").resolve())
                with self.assertRaisesRegex(ValueError, "PATH_TRAVERSAL_BLOCKED"):
                    executor._resolve_vault_target("../taskB/secret.md")


class _RedirectResponse:
    def __init__(self, url: str, location: str):
        self.url = httpx.URL(url)
        self.status_code = 302
        self.headers = {"location": location}

    @property
    def is_redirect(self) -> bool:
        return self.status_code in (301, 302, 303, 307, 308)


class _FakeRedirectClient:
    def __init__(self):
        self.requested = []

    async def get(self, url, **kwargs):
        self.requested.append(url)
        return _RedirectResponse(url, "http://127.0.0.1:9/internal-secret")


class SsrfRedirectTests(unittest.IsolatedAsyncioTestCase):
    async def test_manual_redirect_blocks_loopback_target_before_second_hop(self):
        client = _FakeRedirectClient()
        with self.assertRaisesRegex(ValueError, "SSRF_BLOCKED_IP"):
            await _get_with_safe_redirects(client, "http://93.184.216.34/start")
        self.assertEqual(client.requested, ["http://93.184.216.34/start"])
        self.assertFalse(any("127.0.0.1" in url for url in client.requested))

    async def test_parse_runner_redirect_blocks_loopback_before_download(self):
        class FakeStreamResponse:
            def __init__(self, url, location):
                self.url = httpx.URL(url)
                self.headers = {"location": location}
                self.is_redirect = True
                self.status_code = 302

        class FakeStreamContext:
            def __init__(self, response):
                self.response = response

            async def __aenter__(self):
                return self.response

            async def __aexit__(self, exc_type, exc, tb):
                return False

        class FakeAsyncClient:
            def __init__(self, **kwargs):
                self.requested = []

            async def __aenter__(self):
                return self

            async def __aexit__(self, exc_type, exc, tb):
                return False

            def stream(self, method, url):
                self.requested.append(url)
                return FakeStreamContext(
                    FakeStreamResponse(url, "http://127.0.0.1:9/internal-secret")
                )

        fake_client = FakeAsyncClient()
        with tempfile.TemporaryDirectory() as td, patch.object(
            parse_runner.httpx, "AsyncClient", lambda **kwargs: fake_client
        ):
            with self.assertRaises(parse_runner.ParseJobError) as ctx:
                await parse_runner._download_http_simple(
                    "http://93.184.216.34/start",
                    Path(td),
                )
        self.assertEqual(ctx.exception.code, "SSRF_BLOCKED")
        self.assertEqual(fake_client.requested, ["http://93.184.216.34/start"])
        self.assertFalse(any("127.0.0.1" in url for url in fake_client.requested))


if __name__ == "__main__":
    unittest.main()
