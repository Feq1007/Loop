import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch

from app.parse import runner


class SubtitleParserTests(unittest.TestCase):
    def test_vtt_preserves_timestamps_and_strips_markup(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "demo.zh.vtt"
            path.write_text(
                "WEBVTT\n\n"
                "00:00:01.000 --> 00:00:03.500\n"
                "先统一颜色和字体层级。\n\n"
                "00:00:04.000 --> 00:00:06.250\n"
                "<v Speaker>再用充足留白和清晰栅格</v>\n",
                encoding="utf-8",
            )
            cues = runner._parse_subtitle_cues(path)
            self.assertEqual(len(cues), 2)
            self.assertEqual(cues[0]["start"], "00:00:01.000")
            self.assertEqual(cues[0]["end"], "00:00:03.500")
            self.assertEqual(cues[0]["text"], "先统一颜色和字体层级。")
            self.assertEqual(cues[1]["text"], "再用充足留白和清晰栅格")

    def test_srt_preserves_timestamps(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "demo.srt"
            path.write_text(
                "1\n00:00:01,000 --> 00:00:02,500\n第一条字幕\n\n"
                "2\n00:00:03,000 --> 00:00:04,200\nSecond cue\n",
                encoding="utf-8",
            )
            cues = runner._parse_subtitle_cues(path)
            self.assertEqual(
                cues,
                [
                    {"start": "00:00:01,000", "end": "00:00:02,500", "text": "第一条字幕"},
                    {"start": "00:00:03,000", "end": "00:00:04,200", "text": "Second cue"},
                ],
            )


class MediaParserTests(unittest.IsolatedAsyncioTestCase):
    async def test_video_transcript_preserves_timestamps(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            job_dir = root / "parse" / "job_test"
            source_dir = job_dir / "source"
            source_dir.mkdir(parents=True)
            (source_dir / "video.demo.vtt").write_text(
                "WEBVTT\n\n00:00:01.000 --> 00:00:03.500\n关键方法\n",
                encoding="utf-8",
            )
            with patch.object(runner, "VAULT_ROOT", root), patch.object(
                runner, "_maybe_asr", new=AsyncMock(return_value=(None, []))
            ), patch.object(runner, "_extract_keyframes", return_value=(None, [])):
                parsed = await runner._parse_video(
                    "job_test",
                    job_dir,
                    source_dir,
                    None,
                    {"type": "url", "url": "https://example.invalid/video"},
                    "video",
                    {"asr": False, "ffmpeg": True, "yt_dlp": True, "ocr": True},
                )
            self.assertIn("00:00:01.000 --> 00:00:03.500", parsed["markdown"])
            transcript = json.loads((job_dir / "transcript.json").read_text(encoding="utf-8"))
            self.assertEqual(transcript["subtitles"][0]["cues"][0]["start"], "00:00:01.000")
            self.assertEqual(transcript["subtitles"][0]["cues"][0]["end"], "00:00:03.500")
            self.assertIn("00:00:01.000 --> 00:00:03.500", transcript["timedText"])

    async def test_audio_parser_calls_asr_and_writes_transcript(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            audio = root / "voice.mp3"
            audio.write_bytes(b"fake-audio")
            with patch.object(runner, "VAULT_ROOT", root), patch.object(
                runner, "_maybe_asr", new=AsyncMock(return_value=("这是音频转写文本", []))
            ):
                parsed = await runner._parse_audio(
                    root,
                    audio,
                    "audio/mpeg",
                    {"type": "vault_file", "vaultPath": str(audio)},
                    {"asr": True},
                )
            self.assertIn("这是音频转写文本", parsed["markdown"])
            self.assertEqual(parsed["sourceType"], "audio")
            self.assertEqual(parsed["extra"]["asr"]["mode"], "config_cli")
            transcript = json.loads((root / "transcript.json").read_text(encoding="utf-8"))
            self.assertEqual(transcript["fullText"], "这是音频转写文本")

    async def test_image_parser_uses_ocr_result(self):
        with tempfile.TemporaryDirectory() as td:
            img = Path(td) / "poster.png"
            img.write_bytes(b"fake-image")
            ocr = {
                "engine": "umi-ocr",
                "code": 100,
                "text": "网站美化方法 123",
                "lines": [{"text": "网站美化方法 123", "score": 0.99, "end": "\n"}],
            }
            with patch.object(runner, "_umi_ocr_available", return_value=True), patch.object(
                runner, "_ocr_with_umi", new=AsyncMock(return_value=ocr)
            ):
                parsed = await runner._parse_image(
                    img,
                    "image/png",
                    {"type": "vault_file", "vaultPath": str(img)},
                    {"umi_ocr": True, "tesseract": False, "ocr": True, "asr": False},
                )
            self.assertIn("网站美化方法 123", parsed["markdown"])
            self.assertEqual(parsed["metadata"]["OCR引擎"], "umi-ocr")
            self.assertEqual(parsed["extra"]["ocr"]["engine"], "umi-ocr")

    def test_auth_error_classification(self):
        self.assertTrue(runner._looks_like_auth_error("ERROR: HTTP Error 403: Forbidden"))
        self.assertTrue(runner._looks_like_auth_error("Sign in to confirm you're not a bot"))
        self.assertFalse(runner._looks_like_auth_error("ERROR: Unable to download webpage"))

    def test_ytdlp_total_size_limit_cleanup(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            (root / "video.mp4").write_bytes(b"x" * 10)
            (root / "video.zh.vtt").write_bytes(b"y" * 10)
            old_limit = runner.MAX_PARSE_DOWNLOAD_BYTES
            runner.MAX_PARSE_DOWNLOAD_BYTES = 15
            try:
                with self.assertRaises(runner.ParseJobError) as ctx:
                    runner._collect_new_download_files(root, set())
                self.assertEqual(ctx.exception.code, "FILE_TOO_LARGE")
                self.assertFalse((root / "video.mp4").exists())
                self.assertFalse((root / "video.zh.vtt").exists())
            finally:
                runner.MAX_PARSE_DOWNLOAD_BYTES = old_limit


class ParserHardeningTests(unittest.IsolatedAsyncioTestCase):
    async def test_asr_removes_temporary_wav(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            media = root / "voice.mp3"
            media.write_bytes(b"fake-audio")

            def fake_extract(_ffmpeg, _media, wav_path):
                Path(wav_path).write_bytes(b"wav")
                return True

            with patch.object(
                runner, "_resolve_executable", return_value="/usr/bin/ffmpeg"
            ), patch.object(
                runner, "_extract_audio_16k", side_effect=fake_extract
            ), patch(
                "app.parse.media_cli._invoke_sensevoice_cli",
                return_value={"lines": ["hello asr"]},
            ):
                text, warnings = await runner._maybe_asr(media, root, {"asr": True})
            self.assertEqual(text, "hello asr")
            self.assertEqual(warnings, [])
            self.assertFalse((root / "audio_16k.wav").exists())

    async def test_video_keyframes_run_through_to_thread(self):
        calls = []

        async def fake_to_thread(fn, *args, **kwargs):
            calls.append(getattr(fn, "__name__", ""))
            return fn(*args, **kwargs)

        def fake_keyframes(*args, **kwargs):
            return None, []

        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            job_dir = root / "job_test"
            source_dir = job_dir / "source"
            source_dir.mkdir(parents=True)
            with patch.object(runner, "VAULT_ROOT", root), patch.object(
                runner, "_maybe_asr", new=AsyncMock(return_value=(None, []))
            ), patch.object(
                runner, "_extract_keyframes", new=fake_keyframes
            ), patch.object(runner.asyncio, "to_thread", side_effect=fake_to_thread):
                await runner._parse_video(
                    "job_test",
                    job_dir,
                    source_dir,
                    None,
                    {"type": "url", "url": "https://example.invalid/video"},
                    "video",
                    {"asr": False, "ffmpeg": True, "yt_dlp": True, "ocr": True},
                )
        self.assertIn("fake_keyframes", calls)

    async def test_html_strips_large_head_noise_before_truncation(self):
        with tempfile.TemporaryDirectory() as td:
            html_file = Path(td) / "repo.html"
            noise = "<script>" + ("const a=1;" * 6500) + "</script>"
            html_file.write_text(
                f"<html><head><title>Super Repo</title>{noise}</head>"
                "<body><main><h1>Core Project Summary</h1>"
                "<p>这是一个非常关键的项目正文内容，不能被 head 截断丢失。</p></main></body></html>",
                encoding="utf-8",
            )
            parsed = await runner._parse_text_or_html(
                html_file,
                "text/html",
                {"type": "url", "url": "https://example.invalid/repo"},
                {},
            )
            self.assertEqual(parsed["title"], "Super Repo")
            self.assertIn("Core Project Summary", parsed["markdown"])
            self.assertIn("不能被 head 截断丢失", parsed["markdown"])
            self.assertEqual(parsed["warnings"], [])

    async def test_github_repo_api_parser_and_403_fallback(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            source_dir = root / "parse" / "job_gh" / "source"
            source_dir.mkdir(parents=True)

            async def fake_fetch(_client, url, headers=None, max_bytes=1_500_000):
                if url.endswith("/repos/Feq1007/super-productivity"):
                    return (
                        200,
                        json.dumps(
                            {
                                "full_name": "Feq1007/super-productivity",
                                "description": "To-do list and time tracker",
                                "language": "TypeScript",
                                "stargazers_count": 123,
                                "forks_count": 12,
                                "default_branch": "master",
                                "topics": ["productivity", "angular"],
                                "license": {"spdx_id": "MIT"},
                                "html_url": "https://github.com/Feq1007/super-productivity",
                            }
                        ),
                        url,
                        "application/json",
                    )
                if url.endswith("/readme"):
                    return 200, "# Super Productivity\n\nTrack tasks and time.", url, "text/plain"
                if url.endswith("/contents"):
                    return (
                        200,
                        json.dumps(
                            [
                                {"name": "src", "type": "dir", "size": 0},
                                {"name": "package.json", "type": "file", "size": 2048},
                            ]
                        ),
                        url,
                        "application/json",
                    )
                return 404, "", url, "text/plain"

            with patch.object(runner, "VAULT_ROOT", root), patch.object(
                runner, "_fetch_text_ssrf_safe", side_effect=fake_fetch
            ):
                dl = await runner._try_download_github_repo(
                    "https://github.com/Feq1007/super-productivity", source_dir
                )
                self.assertIsNotNone(dl)
                self.assertEqual(dl["downloadMode"], "github_api")
                self.assertTrue((source_dir / "github_repo.json").exists())
                self.assertTrue((source_dir / "README.md").exists())
                parsed = runner._parse_github_repo(
                    Path(dl["path"]),
                    source_dir,
                    {"type": "url", "url": "https://github.com/Feq1007/super-productivity"},
                    {},
                )
                self.assertEqual(parsed["sourceType"], "github_repo")
                self.assertIn("Feq1007/super-productivity", parsed["markdown"])
                self.assertIn("To-do list and time tracker", parsed["markdown"])
                self.assertIn("- src/", parsed["markdown"])
                self.assertIn("Track tasks and time.", parsed["markdown"])

            async def fake_403(_client, url, headers=None, max_bytes=1_500_000):
                return 403, "rate limit", url, "application/json"

            with patch.object(runner, "VAULT_ROOT", root), patch.object(
                runner, "_fetch_text_ssrf_safe", side_effect=fake_403
            ), patch.object(
                runner,
                "_download_http_simple",
                new=AsyncMock(
                    return_value={
                        "path": str(source_dir / "fallback.html"),
                        "contentType": "text/html",
                        "url": "https://github.com/Feq1007/super-productivity",
                        "sizeBytes": 120,
                    }
                ),
            ) as mock_http:
                fb = await runner._download_url(
                    "https://github.com/Feq1007/super-productivity", source_dir, {}
                )
                mock_http.assert_awaited_once()
                self.assertEqual(fb["downloadMode"], "http_stream")

    def test_memory_context_keeps_parse_ready_system_message(self):
        from app.runtime.memory_context import compact_conversation_history

        messages = [
            {"role": "user", "content": "帮我看看这个项目"},
            {"role": "system", "content": "已启动后台解析", "metaJson": {"parseEvent": "started"}},
            {"role": "assistant", "content": "初步推测这是一个效率工具"},
            {
                "role": "system",
                "content": "后台解析已完成，正在结合探讨上下文补充分析。",
                "metaJson": {
                    "parseEvent": "ready",
                    "parsedTitle": "Feq1007/super-productivity",
                    "parsedExcerpt": "开源待办与时间追踪工具，支持 Jira/GitHub 集成。",
                },
            },
        ]
        compacted = compact_conversation_history(messages)
        self.assertEqual(len(compacted), 3)
        self.assertEqual(compacted[2]["role"], "assistant")
        self.assertIn("[后台解析已汇总]", compacted[2]["content"])
        self.assertIn("Feq1007/super-productivity", compacted[2]["content"])
        self.assertIn("开源待办与时间追踪工具", compacted[2]["content"])


if __name__ == "__main__":
    unittest.main()
