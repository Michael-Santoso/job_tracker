from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    # ── Supabase ──────────────────────────────────────────────────────────────
    supabase_url: str  # used only to derive the JWKS endpoint for JWT verification

    # ── Database ──────────────────────────────────────────────────────────────
    database_url: str
    direct_url: str = ""

    # ── AI — Ollama ───────────────────────────────────────────────────────────
    # Base URL of your running Ollama instance
    ollama_base_url: str = "http://localhost:11434"
    # Vision model — reads screenshots (llava, llava:13b, llama3.2-vision, etc.)
    ollama_vision_model: str = "llava"
    # Text/tool-use model — structured extraction, cover letters, research
    ollama_text_model: str = "llama3.1"

    # ── Google Cloud ──────────────────────────────────────────────────────────
    google_client_id: str
    google_client_secret: str

    # ── Optional ─────────────────────────────────────────────────────────────
    tavily_api_key: str = ""
    frontend_url: str = "http://localhost:3000"

    @property
    def jwks_url(self) -> str:
        return f"{self.supabase_url}/auth/v1/.well-known/jwks.json"

    @property
    def ollama_openai_base_url(self) -> str:
        return f"{self.ollama_base_url}/v1"

    class Config:
        env_file = ".env"


settings = Settings()
