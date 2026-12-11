"""
Clyro Med v3.0 — Main FastAPI Application
"""
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import get_settings
from app.api.v1.router import api_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Startup and shutdown events."""
    settings = get_settings()
    print(f"🏥 {settings.app_name} v{settings.app_version} starting...")
    print(f"🔬 Quantum backend: {settings.quantum_backend}")
    print(f"📐 Face match threshold: {settings.face_match_threshold}")
    yield
    print("🏥 Clyro Med API shutting down...")


def create_app() -> FastAPI:
    """Application factory."""
    settings = get_settings()

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description="Medical Intelligence API — Biometrics, Predictive Diagnostics, Quantum Computing",
        lifespan=lifespan,
        docs_url=f"{settings.api_prefix}/docs",
        redoc_url=f"{settings.api_prefix}/redoc",
    )

    # CORS
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    from app.security.vibeshield.sentinel import SentinelMiddleware
    app.add_middleware(SentinelMiddleware)

    # Auditoria (Etapa 4, M1): registra cada requisição no audit_log.
    # Montado por último para rodar por fora do Sentinel e auditar
    # também os bloqueios do WAF. Não altera o Sentinel nem os headers.
    from app.middleware.audit import AuditMiddleware
    app.add_middleware(AuditMiddleware)

    # Security Headers Middleware
    @app.middleware("http")
    async def add_security_headers(request, call_next):
        response = await call_next(request)
        response.headers["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains; preload"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["X-XSS-Protection"] = "1; mode=block"
        response.headers["Content-Security-Policy"] = "default-src 'self'; frame-ancestors 'none'"
        return response

    # Routes
    app.include_router(api_router, prefix=settings.api_prefix)

    return app


app = create_app()
