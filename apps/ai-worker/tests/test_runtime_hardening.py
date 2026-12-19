import time
import unittest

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


if __name__ == "__main__":
    unittest.main()
