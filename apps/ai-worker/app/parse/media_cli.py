import shlex
import subprocess
from pathlib import Path
from typing import Any, Dict, List

from ..config import (
    SENSEVOICE_CLI_ARGS,
    SENSEVOICE_CLI_PATH,
    SENSEVOICE_MODEL_PATH,
)


def _invoke_sensevoice_cli(wav_path: Path) -> Dict[str, Any]:
    """
    通过子进程列表参数（无 shell=True）直接调用本机 llama-funasr-cli.exe 执行本地离线语音转录。
    """
    raw_tokens = shlex.split(SENSEVOICE_CLI_ARGS, posix=False)
    argv: List[str] = [SENSEVOICE_CLI_PATH]
    for tok in raw_tokens:
        replaced = tok.replace("{model}", SENSEVOICE_MODEL_PATH).replace("{audio}", str(wav_path))
        if replaced:
            argv.append(replaced)

    proc = subprocess.run(
        argv,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=300,
    )
    if proc.returncode != 0:
        raise RuntimeError(
            f"llama-funasr-cli exited with code {proc.returncode}: {(proc.stderr or proc.stdout)[:400]}"
        )

    lines = [ln.strip() for ln in (proc.stdout or "").splitlines() if ln.strip()]
    return {
        "engine": "llama-funasr-cli",
        "cliPath": SENSEVOICE_CLI_PATH,
        "rawText": "\n".join(lines),
        "lines": lines,
    }
