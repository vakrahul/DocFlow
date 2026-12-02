"""Configuration loader for DocFlow backend.

Loads environment variables from:
1. OS environment (highest precedence)
2. Local ./backend/.env
3. Project root ./doc-flow/.env
4. Shared parent ./fde-projects/.env (fallback)
"""

from __future__ import annotations

import os
from pathlib import Path
from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BACKEND_DIR.parent
SHARED_PARENT_DIR = PROJECT_ROOT.parent

# Load in precedence order without overwriting already-loaded vars
for _env_path in (
    BACKEND_DIR / ".env",
    PROJECT_ROOT / ".env",
    SHARED_PARENT_DIR / ".env",
):
    if _env_path.is_file():
        load_dotenv(dotenv_path=_env_path, override=False)


class Settings:
    BACKEND_HOST: str = os.getenv("BACKEND_HOST", "127.0.0.1")
    BACKEND_PORT: int = int(os.getenv("BACKEND_PORT", "8003"))

    SIMULATION_MODE: str = os.getenv("SIMULATION_MODE", "auto").strip().lower()

    OPENAI_API_KEY: str = os.getenv("OPENAI_API_KEY", "").strip()
    OPENAI_VISION_MODEL: str = os.getenv("OPENAI_VISION_MODEL", "gpt-4o").strip()

    GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "").strip()
    GEMINI_VISION_MODEL: str = os.getenv("GEMINI_VISION_MODEL", "gemini-2.5-flash").strip()

    REDIS_URL: str = os.getenv("REDIS_URL", "redis://localhost:6379/0").strip()
    CACHE_TTL_SECONDS: int = int(os.getenv("CACHE_TTL_SECONDS", "3600"))

    ERP_API_URL: str = os.getenv("ERP_API_URL", "").strip()
    ERP_API_KEY: str = os.getenv("ERP_API_KEY", "docflow-erp-sandbox-key-2026").strip()
    ERP_TARGET_SYSTEM: str = os.getenv(
        "ERP_TARGET_SYSTEM", "NetSuite AP Ledger (REST v1)"
    ).strip()

    SAMPLE_DIR: Path = BACKEND_DIR / "sample_invoices"
    UPLOAD_DIR: Path = BACKEND_DIR / "uploaded_invoices"

    @property
    def vision_provider(self) -> str:
        if self.SIMULATION_MODE == "simulation":
            return "layout_engine"
        if self.OPENAI_API_KEY:
            return "openai"
        if self.GEMINI_API_KEY:
            return "gemini"
        return "layout_engine"

    @property
    def vision_engine_label(self) -> str:
        provider = self.vision_provider
        if provider == "openai":
            return f"OpenAI Vision ({self.OPENAI_VISION_MODEL}) + PyPDF"
        if provider == "gemini":
            return f"Gemini Vision ({self.GEMINI_VISION_MODEL}) + PyPDF"
        return "PyPDF Layout-Aware Vision Engine"

    @property
    def using_mock_erp(self) -> bool:
        return not bool(self.ERP_API_URL)

    @property
    def resolved_erp_url(self) -> str:
        if self.ERP_API_URL:
            return self.ERP_API_URL
        return f"http://127.0.0.1:{self.BACKEND_PORT}/api/mock-erp/v1/invoices"


settings = Settings()
settings.SAMPLE_DIR.mkdir(parents=True, exist_ok=True)
settings.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
