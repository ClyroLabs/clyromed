"""
Clyro Med v3.0 — FastAPI Backend Configuration
"""
from pydantic_settings import BaseSettings
from functools import lru_cache


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    # App
    app_name: str = "Clyro Med API"
    app_version: str = "3.0.0"
    debug: bool = False
    api_prefix: str = "/api/v1"

    # Supabase
    supabase_url: str = ""
    supabase_anon_key: str = ""
    supabase_service_role_key: str = ""

    # Google AI
    gemini_api_key: str = ""

    # Quantum
    ibm_quantum_token: str = ""
    quantum_backend: str = "aer_simulator"  # or "ibm_brisbane"

    # Biometrics
    face_match_threshold: float = 0.68
    face_embedding_dim: int = 512
    liveness_threshold: float = 0.85
    max_face_distance: float = 0.4

    # WebAuthn / Passkeys (Etapa 5, B5) — provisão via ambiente.
    # rp_id é o domínio (ex.: clyro-med.vercel.app); origin é a
    # origem exata do frontend (ex.: https://clyro-med.vercel.app).
    webauthn_rp_id: str = ""
    webauthn_rp_name: str = "Clyro Med"
    webauthn_origin: str = ""

    # Security
    jwt_secret_key: str = "change-me-in-production"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60

    # Redis
    redis_url: str = "redis://localhost:6379"

    # CORS
    cors_origins: list[str] = [
        "http://localhost:3000",
        "https://clyro-med.vercel.app",
    ]

    model_config = {"env_file": ".env", "extra": "ignore"}


@lru_cache
def get_settings() -> Settings:
    """Cached settings singleton."""
    return Settings()
