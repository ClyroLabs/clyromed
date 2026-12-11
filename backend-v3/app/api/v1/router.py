"""
Clyro Med v3.0 — API v1 Router
Aggregates all endpoint modules.
"""
from fastapi import APIRouter

from app.api.v1.endpoints import ai, biometrics, diagnostics, quantum, health, data_portal, compliance, appointments, auth, storage

api_router = APIRouter()

# Proxy de IA (Etapa 5, A7): Gemini só via backend, com JWT + guardrails.
api_router.include_router(
    ai.router,
    prefix="/ai",
    tags=["AI Proxy"],
)

api_router.include_router(
    biometrics.router,
    prefix="/biometrics",
    tags=["Biometrics"],
)

api_router.include_router(
    diagnostics.router,
    prefix="/diagnostics",
    tags=["Predictive Diagnostics"],
)

api_router.include_router(
    quantum.router,
    prefix="/quantum",
    tags=["Quantum Computing"],
)

api_router.include_router(
    health.router,
    prefix="/health",
    tags=["Health Records"],
)

api_router.include_router(
    data_portal.router,
    prefix="/data-portal",
    tags=["B2G/B2B Data Portal"],
)

api_router.include_router(
    compliance.router,
    prefix="/compliance",
    tags=["LGPD Compliance"],
)

api_router.include_router(
    appointments.router,
    prefix="/appointments",
    tags=["Consultas e Agenda"],
)

api_router.include_router(
    auth.router,
    prefix="/auth",
    tags=["Auth"],
)

api_router.include_router(
    storage.router,
    prefix="/storage",
    tags=["Storage"],
)

from app.security.vibeshield import commander
api_router.include_router(
    commander.router,
    prefix="/security",
    tags=["VibeShield ASOC"],
)


