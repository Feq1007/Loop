import sys
import time
import types
import unittest
from unittest.mock import patch

from app.runtime import engine
from app.runtime.registry import RuntimeRegistry


class RuntimeBudgetTests(unittest.TestCase):
    def test_elapsed_seconds_uses_persisted_wall_clock(self):
        state = {"started_at": time.time() - 5}
        elapsed = engine._elapsed_seconds(state)
        self.assertGreaterEqual(elapsed, 4.0)
        self.assertLess(elapsed, 7.0)

    def test_elapsed_seconds_returns_zero_without_started_at(self):
        self.assertEqual(engine._elapsed_seconds({}), 0.0)


class RuntimeRegistryCacheTests(unittest.IsolatedAsyncioTestCase):
    async def test_fetch_overview_reuses_ttl_cache_and_refreshes_on_force(self):
        class FakeMcp:
            def __init__(self):
                self.calls = 0

            async def api_get(self, path):
                self.calls += 1
                return {"skills": [], "agents": [], "teams": [], "tools": []}

        fake = FakeMcp()
        registry = RuntimeRegistry(fake)
        first = await registry.fetch_overview()
        second = await registry.fetch_overview()
        self.assertEqual(first, second)
        self.assertEqual(fake.calls, 1)

        await registry.fetch_overview(force_refresh=True)
        self.assertEqual(fake.calls, 2)

        registry._overview_cache_at = 0
        await registry.fetch_overview()
        self.assertEqual(fake.calls, 3)


class RuntimeStreamingTests(unittest.IsolatedAsyncioTestCase):
    async def test_call_llm_step_streams_coalesced_text_deltas(self):
        class FakeDelta:
            def __init__(self, content=None, tool_calls=None):
                self.content = content
                self.tool_calls = tool_calls

        class FakeChoice:
            def __init__(self, delta):
                self.delta = delta

        class FakeChunk:
            def __init__(self, choices):
                self.choices = choices

        class FakeStream:
            def __init__(self, chunks):
                self._chunks = list(chunks)

            def __aiter__(self):
                self._idx = 0
                return self

            async def __anext__(self):
                if self._idx >= len(self._chunks):
                    raise StopAsyncIteration
                item = self._chunks[self._idx]
                self._idx += 1
                return item

        chunks = [
            FakeChunk([FakeChoice(FakeDelta(content="你好，"))]),
            FakeChunk([FakeChoice(FakeDelta(content="这是"))]),
            FakeChunk([FakeChoice(FakeDelta(content="一段非常完整的流式输出测试"))]),
            FakeChunk([]),  # 空 choices 的 usage chunk
            FakeChunk([FakeChoice(FakeDelta(content="！"))]),
        ]

        captured_kwargs = {}

        class FakeCompletions:
            async def create(self, **kwargs):
                captured_kwargs.update(kwargs)
                return FakeStream(chunks)

        class FakeChat:
            def __init__(self):
                self.completions = FakeCompletions()

        class FakeAsyncOpenAI:
            def __init__(self, api_key=None, base_url=None):
                self.chat = FakeChat()

        class FakeExecutor:
            openai_tools = []

            def resolve_real_name(self, name):
                return name

        fake_openai = types.ModuleType("openai")
        fake_openai.AsyncOpenAI = FakeAsyncOpenAI
        emitted = []

        async def on_delta(text):
            emitted.append(text)

        with patch.dict(sys.modules, {"openai": fake_openai}), \
             patch.object(engine, "LLM_MODE", "openai"), \
             patch.object(engine, "OPENAI_API_KEY", "sk-test"):
            result = await engine._call_llm_step(
                [{"role": "user", "content": "hi"}],
                FakeExecutor(),
                "hi",
                on_delta=on_delta,
            )

        self.assertTrue(captured_kwargs.get("stream"))
        expected = "你好，这是一段非常完整的流式输出测试！"
        self.assertEqual(result["content"], expected)
        self.assertEqual(result["tool_calls"], [])
        self.assertEqual("".join(emitted), expected)
        self.assertGreaterEqual(len(emitted), 2)

    async def test_call_llm_step_reassembles_streamed_tool_calls_and_suppresses_buffer(self):
        class FakeFn:
            def __init__(self, name=None, arguments=None):
                self.name = name
                self.arguments = arguments

        class FakeTcDelta:
            def __init__(self, index, id=None, fn=None):
                self.index = index
                self.id = id
                self.function = fn

        class FakeDelta:
            def __init__(self, content=None, tool_calls=None):
                self.content = content
                self.tool_calls = tool_calls

        class FakeChoice:
            def __init__(self, delta):
                self.delta = delta

        class FakeChunk:
            def __init__(self, choices):
                self.choices = choices

        class FakeStream:
            def __init__(self, chunks):
                self._chunks = list(chunks)

            def __aiter__(self):
                self._idx = 0
                return self

            async def __anext__(self):
                if self._idx >= len(self._chunks):
                    raise StopAsyncIteration
                item = self._chunks[self._idx]
                self._idx += 1
                return item

        chunks = [
            FakeChunk([FakeChoice(FakeDelta(content="先查一下"))]),  # < 12 chars，仍在缓冲
            FakeChunk([FakeChoice(FakeDelta(tool_calls=[
                FakeTcDelta(0, id="call_1", fn=FakeFn(name="workbench__tasks", arguments='{"limit":')),
            ]))]),
            FakeChunk([FakeChoice(FakeDelta(tool_calls=[
                FakeTcDelta(0, fn=FakeFn(arguments=' 5}')),
                FakeTcDelta(1, id="call_2", fn=FakeFn(name="fs__read", arguments='{"path":"a"}')),
            ]))]),
            FakeChunk([FakeChoice(FakeDelta(content="尾随文本不应发出"))]),
        ]

        class FakeCompletions:
            async def create(self, **kwargs):
                return FakeStream(chunks)

        class FakeChat:
            def __init__(self):
                self.completions = FakeCompletions()

        class FakeAsyncOpenAI:
            def __init__(self, api_key=None, base_url=None):
                self.chat = FakeChat()

        class FakeExecutor:
            openai_tools = [{"type": "function", "function": {"name": "workbench__tasks"}}]

            def resolve_real_name(self, name):
                return name.replace("__", ".")

        fake_openai = types.ModuleType("openai")
        fake_openai.AsyncOpenAI = FakeAsyncOpenAI
        emitted = []

        async def on_delta(text):
            emitted.append(text)

        with patch.dict(sys.modules, {"openai": fake_openai}), \
             patch.object(engine, "LLM_MODE", "openai"), \
             patch.object(engine, "OPENAI_API_KEY", "sk-test"):
            result = await engine._call_llm_step(
                [{"role": "user", "content": "list"}],
                FakeExecutor(),
                "list",
                on_delta=on_delta,
            )

        self.assertEqual(emitted, [])
        self.assertEqual(len(result["tool_calls"]), 2)
        self.assertEqual(result["tool_calls"][0]["id"], "call_1")
        self.assertEqual(result["tool_calls"][0]["name"], "workbench.tasks")
        self.assertEqual(result["tool_calls"][0]["arguments"], {"limit": 5})
        self.assertEqual(result["tool_calls"][1]["id"], "call_2")
        self.assertEqual(result["tool_calls"][1]["name"], "fs.read")
        self.assertEqual(result["tool_calls"][1]["arguments"], {"path": "a"})


if __name__ == "__main__":
    unittest.main()
