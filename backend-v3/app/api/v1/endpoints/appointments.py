"""
Clyro Med v3.0 — endpoints de consultas e agenda (Etapa 3).

Montado em /api/v1/appointments. Lê/escreve a tabela `consultations`
do schema (status SCHEDULED/IN_PROGRESS/COMPLETED/CANCELLED).

MOCK HONESTO: GET /availability devolve slots fixos (09:00, 10:30,
14:15, 16:00) — os mesmos do bot Flask (`backend/check_availability`) —
porque não existe agenda real de médicos. A disponibilidade real é
trabalho das Etapas 6–7. Nada aqui inventa consulta marcada.
"""
import logging

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from app.core.supabase_client import require_supabase_client
from app.api.v1.endpoints.deps import get_current_user
from app.services.human_review import resolve_reviews_for_consultation

logger = logging.getLogger(__name__)
router = APIRouter()

# Etapa 4 (M4): FSM de `consultations.status` — espelho em Python do
# trigger `enforce_status_transition` da migração da Etapa 4 (trilha
# schema, S6), que por sua vez espelha estas transições. O trigger no
# banco continua sendo a autoridade; este espelho responde 409 antes
# de chegar ao banco. Terminais (COMPLETED/CANCELLED) não têm saída.
CONSULTATION_TRANSITIONS: dict[str, set[str]] = {
    "SCHEDULED": {"IN_PROGRESS", "CANCELLED"},
    "IN_PROGRESS": {"COMPLETED", "CANCELLED"},
    "COMPLETED": set(),
    "CANCELLED": set(),
}

TERMINAL_STATUSES = {"COMPLETED", "CANCELLED"}


def validate_consultation_transition(current: str, new: str) -> bool:
    """True quando a transição de status é permitida (mesma regra do trigger)."""
    if current == new:
        return True
    return new in CONSULTATION_TRANSITIONS.get(current, set())

# Slots fixos herdados do bot Flask — MOCK, ver docstring do módulo.
MOCK_SLOTS = ["09:00", "10:30", "14:15", "16:00"]


class ConsultationCreate(BaseModel):
    patient_id: str
    doctor_id: str
    specialty: str = "general"
    scheduled_at: str  # ISO 8601
    notes: str | None = None


class ConsultationUpdate(BaseModel):
    status: str | None = Field(default=None, pattern="^(SCHEDULED|IN_PROGRESS|COMPLETED|CANCELLED)$")
    notes: str | None = None
    prescription: str | None = None
    started_at: str | None = None
    ended_at: str | None = None


@router.get("/availability")
async def get_availability(
    doctor_id: str = Query(...),
    date: str = Query(..., description="Data ISO (YYYY-MM-DD)"),
    current_user: dict = Depends(get_current_user),
):
    """Slots disponíveis de um médico numa data — MOCK (slots fixos).

    Não consulta agenda real: não existe fonte de disponibilidade de
    médicos no sistema. Retorna os slots fixos do bot Flask.
    """
    return {
        "doctor_id": doctor_id,
        "date": date,
        "slots": MOCK_SLOTS,
        "mock": True,
        "note": "Disponibilidade simulada — agenda real nas Etapas 6–7.",
    }


@router.get("/")
async def list_consultations(
    patient_id: str | None = Query(default=None),
    doctor_id: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(20, ge=1, le=100),
    current_user: dict = Depends(get_current_user),
):
    """Lista consultas, com filtros opcionais por paciente, médico e status."""
    client = require_supabase_client()
    try:
        query = client.table("consultations").select("*").order("scheduled_at", desc=True).limit(limit)
        if patient_id:
            query = query.eq("patient_id", patient_id)
        if doctor_id:
            query = query.eq("doctor_id", doctor_id)
        if status_filter:
            query = query.eq("status", status_filter)
        res = query.execute()
    except Exception as exc:  # noqa: BLE001
        logger.error(f"consultations select failed: {exc}")
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Falha ao listar consultas no Supabase.") from exc
    return {"consultations": res.data or []}


@router.post("/", status_code=status.HTTP_201_CREATED)
async def create_consultation(
    payload: ConsultationCreate,
    current_user: dict = Depends(get_current_user),
):
    """Agenda uma consulta (status inicial SCHEDULED).

    Não cobra nada e não confirma pagamento: o split 85/15 e o gateway
    são da Etapa 8. O valor (amount_cents/platform_fee_cents) fica 0
    até lá.
    """
    client = require_supabase_client()
    body = payload.model_dump(exclude_none=True)
    body["status"] = "SCHEDULED"
    try:
        res = client.table("consultations").insert(body).execute()
    except Exception as exc:  # noqa: BLE001
        logger.error(f"consultations insert failed: {exc}")
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Falha ao agendar consulta no Supabase.") from exc
    return {"consultation": (res.data or [None])[0]}


@router.get("/{consultation_id}")
async def get_consultation(
    consultation_id: str,
    current_user: dict = Depends(get_current_user),
):
    """Uma consulta por id."""
    client = require_supabase_client()
    try:
        res = client.table("consultations").select("*").eq("id", consultation_id).single().execute()
    except Exception as exc:  # noqa: BLE001
        logger.error(f"consultation select failed: {exc}")
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Falha ao ler consulta no Supabase.") from exc
    if not res.data:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Consulta não encontrada.")
    return {"consultation": res.data}


@router.patch("/{consultation_id}")
async def update_consultation(
    consultation_id: str,
    payload: ConsultationUpdate,
    current_user: dict = Depends(get_current_user),
):
    """Atualiza status/notas/prescrição de uma consulta.

    Etapa 4 (M4): a transição de status passa pelo espelho da FSM
    (`validate_consultation_transition`); transição proibida responde
    409 antes do banco (o trigger `enforce_status_transition` é a
    autoridade final). Status terminal resolve as revisões humanas
    abertas da consulta, como no trigger intelscandoc 0008.
    """
    client = require_supabase_client()
    body = payload.model_dump(exclude_none=True)
    if not body:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Nada para atualizar.")
    new_status = body.get("status")
    if new_status:
        try:
            current = (
                client.table("consultations")
                .select("status")
                .eq("id", consultation_id)
                .single()
                .execute()
            )
        except Exception as exc:  # noqa: BLE001
            logger.error(f"consultation select failed: {exc}")
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Falha ao ler consulta no Supabase.") from exc
        if not current.data:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Consulta não encontrada.")
        current_status = current.data.get("status")
        if not validate_consultation_transition(current_status, new_status):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Transição de status não permitida: {current_status} -> {new_status}.",
            )
    try:
        res = client.table("consultations").update(body).eq("id", consultation_id).execute()
    except Exception as exc:  # noqa: BLE001
        logger.error(f"consultations update failed: {exc}")
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Falha ao atualizar consulta no Supabase.") from exc
    if not res.data:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Consulta não encontrada.")
    if new_status in TERMINAL_STATUSES:
        resolve_reviews_for_consultation(consultation_id, resolved_by=current_user.get("user_id"))
    return {"consultation": res.data[0]}
