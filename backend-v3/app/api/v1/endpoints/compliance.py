"""
Clyro Med v3.0 — endpoints de compliance LGPD (Etapa 3).

Montado em /api/v1/compliance. Liga o ComplianceService.

SIMULADO, NÃO PERSISTIDO: `update_consents` só registra em log (não
grava consentimento — não existe tabela `user_consents` no schema);
`get_data_portability` devolve payload fictício; `execute_right_to_erasure`
só loga (não apaga nada). A persistência real, a trilha de auditoria no
banco e o consentimento explícito são da Etapa 8. Toda resposta carrega
"simulated": true.
"""
import logging

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.api.v1.endpoints.deps import get_current_user
from app.services.compliance_service import get_compliance_service

logger = logging.getLogger(__name__)
router = APIRouter()


class ConsentsUpdate(BaseModel):
    user_id: str
    consents: dict[str, bool]


@router.post("/consents")
async def update_consents(
    payload: ConsentsUpdate,
    service=Depends(get_compliance_service),
    current_user: dict = Depends(get_current_user),
):
    """Atualiza consentimento granular (LGPD) — SIMULADO, não persistido."""
    result = await service.update_consents(payload.user_id, payload.consents)
    result["simulated"] = True
    result["note"] = "Consentimento apenas registrado em log — sem tabela user_consents (Etapa 8)."
    return result


@router.get("/portability/{user_id}")
async def get_portability(
    user_id: str,
    service=Depends(get_compliance_service),
    current_user: dict = Depends(get_current_user),
):
    """Exporta todos os dados do usuário (direito à portabilidade) — MOCK."""
    result = await service.get_data_portability(user_id)
    result["simulated"] = True
    result["note"] = "Payload fictício — exportação real na Etapa 8."
    return result


@router.post("/erasure/{user_id}")
async def execute_erasure(
    user_id: str,
    service=Depends(get_compliance_service),
    current_user: dict = Depends(get_current_user),
):
    """Executa o direito ao esquecimento — SIMULADO, nada é apagado."""
    result = await service.execute_right_to_erasure(user_id)
    result["simulated"] = True
    result["note"] = "Nenhum dado foi apagado — deleção real na Etapa 8, com Diretor Técnico e DPO."
    return result
