"""
Clyro Med v3.0 — endpoints de compliance LGPD (Etapa 5, A3).

Montado em /api/v1/compliance. Liga o ComplianceService REAL
(persistência em user_consents, portabilidade com dados reais,
apagamento com deleted_at + destruição do template biométrico).

Autorização: portabilidade e apagamento só do próprio usuário ou por
ADMIN (require_self_or_admin); consentimento só do próprio usuário
ou por ADMIN. Nenhuma resposta carrega "simulated": true.
"""
import logging

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.api.v1.endpoints.deps import get_current_user, require_self_or_admin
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
    """Atualiza o consentimento granular (LGPD) — persiste em user_consents."""
    require_self_or_admin(payload.user_id, current_user)
    return await service.update_consents(payload.user_id, payload.consents)


@router.get("/consents/{user_id}")
async def get_consents(
    user_id: str,
    service=Depends(get_compliance_service),
    current_user: dict = Depends(get_current_user),
):
    """Consentimentos atuais do usuário."""
    require_self_or_admin(user_id, current_user)
    return {"user_id": user_id, "consents": await service.get_consents(user_id)}


@router.get("/portability/{user_id}")
async def get_portability(
    user_id: str,
    service=Depends(get_compliance_service),
    current_user: dict = Depends(get_current_user),
):
    """Exporta os dados reais do usuário (direito à portabilidade)."""
    require_self_or_admin(user_id, current_user)
    return await service.get_data_portability(user_id)


@router.post("/erasure/{user_id}")
async def execute_erasure(
    user_id: str,
    service=Depends(get_compliance_service),
    current_user: dict = Depends(get_current_user),
):
    """Executa o direito ao esquecimento (apagamento lógico + anonimização).

    Sem DELETE direto em dados clínicos; o template biométrico é
    destruído e o perfil é anonimizado (ver compliance_service).
    """
    require_self_or_admin(user_id, current_user)
    return await service.execute_right_to_erasure(user_id)
