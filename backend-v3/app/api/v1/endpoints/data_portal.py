"""
Clyro Med v3.0 — endpoints do portal de dados B2G/B2B (Etapa 3).

Montado em /api/v1/data-portal. Liga o DataPortalService.

MOCK HONESTO: as estatísticas são números fixos (142850 registros,
23 regiões), as tendências usam ruído de Laplace sobre contagens fixas
e a exportação devolve um job_id aleatório sem despachar Celery. Os
dados reais viriam da view `anonymized_health_stats` (k-anonymity k=5)
— trabalho da Etapa 5, depois do schema aplicado.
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
    k_anonymity: int = Field(default=5, ge=2, le=50)
    epsilon: float = Field(default=1.0, ge=0.1, le=10.0)


@router.get("/stats")
async def get_stats(
    service=Depends(get_data_portal_service),
    current_user: dict = Depends(get_current_user),
):
    """Estatísticas globais anonimizadas — MOCK (números fixos)."""
    stats = await service.get_portal_stats()
    stats["mock"] = True
    return stats


@router.get("/trends")
async def get_trends(
    region: str | None = Query(default=None),
    specialty: str | None = Query(default=None),
    period: str = Query(default="2026-04"),
    service=Depends(get_data_portal_service),
    current_user: dict = Depends(get_current_user),
):
    """Tendências epidemiológicas anonimizadas — MOCK (ruído sobre fixos)."""
    trends = await service.get_epidemiological_trends(region, specialty, period)
    return {"trends": trends, "mock": True}


@router.post("/export")
async def export_dataset(
    payload: ExportRequest,
    service=Depends(get_data_portal_service),
    current_user: dict = Depends(get_current_user),
):
    """Dispara exportação de dataset anonimizado — MOCK (job fictício).

    Nenhum job Celery é despachado; o job_id devolvido não existe.
    """
    result = await service.export_anonymized_dataset(
        payload.format, payload.region, payload.k_anonymity, payload.epsilon
    )
    result["mock"] = True
    result["note"] = "Exportação simulada — nenhum job foi despachado."
    return result
