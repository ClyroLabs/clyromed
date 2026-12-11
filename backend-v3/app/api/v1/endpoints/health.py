"""
Clyro Med v3.0 — endpoints de saúde (Etapa 3).

Montado em /api/v1/health. Cobre:
- liveness/readiness (públicos — o HEALTHCHECK do Dockerfile bate aqui);
- prontuário (health_records), sinais vitais (vital_signs_derived) e
  pacientes (users com role PATIENT + perfil patients).

Leitura/escrita vão ao Supabase via app.core.supabase_client. Sem
Supabase configurado, os endpoints de dados respondem 503 (nunca mock de
banco). O papel do usuário é validado pelo JWT (deps.get_current_user);
o enforcement fino por papel é das Etapas 4–5.
"""
import logging

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.core.supabase_client import is_supabase_configured, require_supabase_client
from app.api.v1.endpoints.deps import get_current_user

logger = logging.getLogger(__name__)
router = APIRouter()


# ─── Modelos ───

class HealthRecordCreate(BaseModel):
    user_id: str
    record_type: str = Field(..., pattern="^(CHECKIN|EXAM|CONSULTATION|TRIAGE)$")
    data: dict = Field(default_factory=dict)
    risk_score: float | None = Field(default=None, ge=0, le=100)
    risk_factors: list[str] = Field(default_factory=list)
    provider_id: str | None = None


class VitalSignCreate(BaseModel):
    patient_uuid: str
    heart_rate_bpm: float | None = None
    hrv_ms: float | None = None
    respiratory_rate: float | None = None
    stress_index: float | None = Field(default=None, ge=0, le=1)
    source: str = "manual"


# ─── Liveness / readiness (públicos) ───

@router.get("", include_in_schema=True)
@router.get("/", include_in_schema=False)
async def liveness():
    """Liveness probe — usado pelo HEALTHCHECK do Docker. Sempre 200."""
    settings = get_settings()
    return {"status": "ok", "service": "clyro-med-api", "version": settings.app_version}


@router.get("/ready")
async def readiness():
    """Readiness: diz o que está configurado (só booleanos, nunca valores)."""
    settings = get_settings()
    supabase_ok = is_supabase_configured()
    gemini_ok = bool(settings.gemini_api_key)
    return {
        "status": "ready" if supabase_ok else "degraded",
        "supabase_configured": supabase_ok,
        "gemini_configured": gemini_ok,
        "version": settings.app_version,
    }


# ─── Prontuário (health_records) ───

@router.get("/records")
async def list_health_records(
    user_id: str = Query(...),
    limit: int = Query(20, ge=1, le=100),
    current_user: dict = Depends(get_current_user),
):
    """Lista registros de saúde de um usuário (mais recentes primeiro)."""
    client = require_supabase_client()
    try:
        res = (
            client.table("health_records")
            .select("*")
            .eq("user_id", user_id)
            .order("created_at", desc=True)
            .limit(limit)
            .execute()
        )
    except Exception as exc:  # noqa: BLE001 - erro do banco vira 502
        logger.error(f"health_records select failed: {exc}")
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Falha ao ler prontuário no Supabase.") from exc
    return {"user_id": user_id, "records": res.data or []}


@router.post("/records", status_code=status.HTTP_201_CREATED)
async def create_health_record(
    payload: HealthRecordCreate,
    current_user: dict = Depends(get_current_user),
):
    """Cria um registro de saúde (CHECKIN, EXAM, CONSULTATION ou TRIAGE)."""
    client = require_supabase_client()
    try:
        res = client.table("health_records").insert(payload.model_dump(exclude_none=True)).execute()
    except Exception as exc:  # noqa: BLE001
        logger.error(f"health_records insert failed: {exc}")
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Falha ao gravar prontuário no Supabase.") from exc
    return {"record": (res.data or [None])[0]}


# ─── Sinais vitais (vital_signs_derived) ───

@router.get("/vitals")
async def list_vital_signs(
    patient_uuid: str = Query(...),
    limit: int = Query(50, ge=1, le=200),
    current_user: dict = Depends(get_current_user),
):
    """Lista sinais vitais derivados (rPPG, manual ou wearable)."""
    client = require_supabase_client()
    try:
        res = (
            client.table("vital_signs_derived")
            .select("*")
            .eq("patient_uuid", patient_uuid)
            .order("timestamp", desc=True)
            .limit(limit)
            .execute()
        )
    except Exception as exc:  # noqa: BLE001
        logger.error(f"vital_signs select failed: {exc}")
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Falha ao ler sinais vitais no Supabase.") from exc
    return {"patient_uuid": patient_uuid, "vitals": res.data or []}


@router.post("/vitals", status_code=status.HTTP_201_CREATED)
async def create_vital_sign(
    payload: VitalSignCreate,
    current_user: dict = Depends(get_current_user),
):
    """Grava um sinal vital derivado. `source` indica a origem
    ('rPPG', 'manual' ou 'wearable'). O rPPG real ainda é mock no
    clinical_graph (ver ETAPA3.md) — este endpoint só persiste o que
    recebe, sem inventar valores."""
    client = require_supabase_client()
    try:
        res = client.table("vital_signs_derived").insert(payload.model_dump(exclude_none=True)).execute()
    except Exception as exc:  # noqa: BLE001
        logger.error(f"vital_signs insert failed: {exc}")
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Falha ao gravar sinal vital no Supabase.") from exc
    return {"vital": (res.data or [None])[0]}


# ─── Pacientes ───

@router.get("/patients")
async def list_patients(
    limit: int = Query(20, ge=1, le=100),
    current_user: dict = Depends(get_current_user),
):
    """Lista pacientes (users com role PATIENT)."""
    client = require_supabase_client()
    try:
        res = (
            client.table("users")
            .select("id,email,first_name,last_name,role,plan_id,biometric_verified,created_at")
            .eq("role", "PATIENT")
            .order("created_at", desc=True)
            .limit(limit)
            .execute()
        )
    except Exception as exc:  # noqa: BLE001
        logger.error(f"users select failed: {exc}")
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Falha ao listar pacientes no Supabase.") from exc
    return {"patients": res.data or []}


@router.get("/patients/{patient_id}")
async def get_patient(
    patient_id: str,
    current_user: dict = Depends(get_current_user),
):
    """Perfil de um paciente (users + extensão patients, se existir)."""
    client = require_supabase_client()
    try:
        user_res = client.table("users").select("*").eq("id", patient_id).single().execute()
        patient_res = client.table("patients").select("*").eq("patient_uuid", patient_id).execute()
    except Exception as exc:  # noqa: BLE001
        logger.error(f"patient select failed: {exc}")
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Falha ao ler paciente no Supabase.") from exc
    if not user_res.data:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Paciente não encontrado.")
    return {
        "user": user_res.data,
        "patient_profile": (patient_res.data or [None])[0],
    }
