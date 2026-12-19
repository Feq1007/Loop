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


if __name__ == "__main__":
    unittest.main()
