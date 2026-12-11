"""
Clyro Med v3.0 — endpoints do portal de dados B2G/B2B (Etapa 5, A4).

Montado em /api/v1/data-portal. Liga o DataPortalService REAL:
- GET /stats e /trends leem a view anonymized_health_stats
  (k-anonimato >= 5 garantido pela view).
- POST /export cria um job REAL em data_export_jobs (status queued);
  GET /export/{job_id} devolve o status real do job.

Nenhuma resposta carrega "mock": true nem "Exportação simulada".
Sem Supabase: 503. Sem as tabelas/view: 502 honesto.
"""
import logging

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field

from app.api.v1.endpoints.deps import get_current_user
from app.services.data_portal_service import get_data_portal_service

logger = logging.getLogger(__name__)
router = APIRouter()


class ExportRequest(BaseModel):
    format: str = Field(default="csv", pattern="^(csv|json|fhir)$")
    region: str | None = None
    k_anonymity: int = Field(default=5, ge=5, le=50)
    epsilon: float = Field(default=1.0, ge=0.1, le=10.0)


@router.get("/stats")
async def get_stats(
    service=Depends(get_data_portal_service),
    current_user: dict = Depends(get_current_user),
):
    """Estatísticas globais anonimizadas (view anonymized_health_stats)."""
    return await service.get_portal_stats()


@router.get("/trends")
async def get_trends(
    region: str | None = Query(default=None),
    specialty: str | None = Query(default=None),
    period: str = Query(default="2026-04"),
    service=Depends(get_data_portal_service),
    current_user: dict = Depends(get_current_user),
):
    """Tendências epidemiológicas anonimizadas (view, k >= 5)."""
    trends = await service.get_epidemiological_trends(region, specialty, period)
    return {"trends": trends}


@router.post("/export")
async def export_dataset(
    payload: ExportRequest,
    service=Depends(get_data_portal_service),
    current_user: dict = Depends(get_current_user),
):
    """Cria um job real de exportação de dataset anonimizado."""
    return await service.export_anonymized_dataset(
        payload.format, payload.region, payload.k_anonymity, payload.epsilon,
        requested_by=current_user.get("user_id"),
    )


@router.get("/export/{job_id}")
async def get_export_job(
    job_id: str,
    service=Depends(get_data_portal_service),
    current_user: dict = Depends(get_current_user),
):
    """Status real de um job de exportação."""
    return await service.get_export_job(job_id)
