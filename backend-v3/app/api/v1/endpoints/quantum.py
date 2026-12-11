"""
Clyro Med v3.0 — endpoints de quantum (Etapa 3).

Montado em /api/v1/quantum. Liga o QuantumService.

MOCK HONESTO e CONGELADO NO MVP: o "QAOA" é simulado com números
aleatórios (sem import de qiskit, sem backend quântico). O endpoint
existe para o contrato da API; a decisão sobre manter ou cortar o
quantum_service é da Etapa 5 (o plano congela quantum no MVP).
"""
import logging

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.api.v1.endpoints.deps import get_current_user
from app.services.quantum_service import QuantumService
from app.core.config import Settings, get_settings

logger = logging.getLogger(__name__)
router = APIRouter()


class OptimizeThresholdRequest(BaseModel):
    similarities: list[float] = Field(..., min_length=1)
    current_threshold: float = Field(..., ge=0, le=1)
    num_qubits: int = Field(default=4, ge=2, le=8)


def get_quantum_service(settings: Settings = Depends(get_settings)) -> QuantumService:
    return QuantumService(settings)


@router.post("/optimize-threshold")
async def optimize_threshold(
    payload: OptimizeThresholdRequest,
    service: QuantumService = Depends(get_quantum_service),
    current_user: dict = Depends(get_current_user),
):
    """Otimiza o limiar de decisão de face match via QAOA — MOCK.

    Retorna o resultado do serviço (simulado) com a flag "mock": true.
    """
    result = await service.optimize_threshold_qaoa(
        payload.similarities, payload.current_threshold, payload.num_qubits
    )
    result["mock"] = True
    result["note"] = "QAOA simulado — sem backend quântico real (congelado no MVP)."
    return result
