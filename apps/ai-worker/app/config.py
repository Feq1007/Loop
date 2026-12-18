import os
from pathlib import Path
from dotenv import load_dotenv

REPO_ROOT = Path(__file__).resolve().parents[3]
load_dotenv(REPO_ROOT / ".env")


def _resolve(p: str) -> Path:
    path = Path(p)
    return path if path.is_absolute() else (REPO_ROOT / path).resolve()


TS_CORE_URL = os.getenv("TS_CORE_URL", "http://127.0.0.1:3891").rstrip("/")
AUTH_TOKEN = os.getenv("WORKPLATFORM_AUTH_TOKEN", "")
VAULT_ROOT = _resolve(os.getenv("VAULT_ROOT", "./vault_sandbox"))
PLUGINS_ROOT = REPO_ROOT / "plugins"
RUNTIME_ROOT = REPO_ROOT / "runtime"
CHECKPOINT_DB_PATH = _resolve(os.getenv("CHECKPOINT_DB_PATH", "./data/ai_checkpoints.db"))
CHECKPOINT_DB_PATH.parent.mkdir(parents=True, exist_ok=True)
RUNTIME_FETCH_ALLOWLIST = [
    h.strip().lower()
    for h in os.getenv("RUNTIME_FETCH_ALLOWLIST", "").split(",")
    if h.strip()
]

LLM_MODE = os.getenv("LLM_MODE", "mock").lower()
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")
OPENAI_BASE_URL = os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1")
OPENAI_MODEL = os.getenv("OPENAI_MODEL", "gpt-4o-mini")

ASR_MODE = os.getenv("ASR_MODE", "cli").lower()
SENSEVOICE_CLI_PATH = os.getenv(
    "SENSEVOICE_CLI_PATH", "D:/Software/Tools/sensevice/llama-funasr-sensevoice.exe"
).strip()
SENSEVOICE_MODEL_PATH = os.getenv("SENSEVOICE_MODEL_PATH", "").strip()
SENSEVOICE_CLI_ARGS = os.getenv("SENSEVOICE_CLI_ARGS", "-m {model} -a {audio}").strip()
