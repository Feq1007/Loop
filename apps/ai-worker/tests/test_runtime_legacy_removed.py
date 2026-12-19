import importlib
import importlib.util
import unittest

from app.parse import media_cli


class LegacyWorkerRemovalTests(unittest.TestCase):
    def test_only_unified_runtime_and_content_parse_routes_remain(self):
        main = importlib.import_module("app.main")
        paths = {getattr(route, "path", "") for route in main.app.routes}

        for removed in (
            "/runs",
            "/runs/{thread_id}/resume",
            "/runs/dev-agent",
            "/runs/dev-agent/{thread_id}/resume",
            "/runs/review-analyst",
            "/runs/idea-brainstorm",
            "/runs/distill-memory",
        ):
            self.assertNotIn(removed, paths)

        for kept in ("/health", "/jobs/execute", "/runtime/runs"):
            self.assertIn(kept, paths)

    def test_graphs_and_media_runner_modules_are_removed(self):
        self.assertIsNone(importlib.util.find_spec("app.graphs"))
        self.assertIsNone(importlib.util.find_spec("app.media_runner"))
        self.assertTrue(callable(media_cli._invoke_sensevoice_cli))


if __name__ == "__main__":
    unittest.main()
