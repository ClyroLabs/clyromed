"""
Clyro Med v3.0 — endpoints de biometria (Etapa 3).

Montado em /api/v1/biometrics. Liga o BiometricsService.

MOCK HONESTO: o serviço gera embedding aleatório normalizado, liveness
aleatória (0,88–0,99) e `match_face` devolve "u_demo_001" em ~90% das
vezes — não há InsightFace real nem escrita no pgvector (o código
Supabase está comentado no serviço). Toda resposta carrega "mock": true.
Nunca usar estes endpoints como prova de identidade.
"""
import logging

from fastapi import APIRouter, Depends, File, Form, UploadFile
from pydantic import BaseModel

from app.api.v1.endpoints.deps import get_current_user
from app.services.biometrics_service import get_biometrics_service

logger = logging.getLogger(__name__)
router = APIRouter()


class BiometricResult(BaseModel):
    user_id: str | None = None
    embedding_dim: int | None = None
    quality_score: float | None = None
    liveness_verified: bool | None = None
    liveness_score: float | None = None
    matched_user_id: str | None = None
    similarity: float | None = None
    mock: bool = True


@router.post("/enroll", response_model=BiometricResult)
async def enroll_face(
    user_id: str = Form(...),
    image: UploadFile = File(...),
    service=Depends(get_biometrics_service),
    current_user: dict = Depends(get_current_user),
):
    """Cadastra a biometria facial de um usuário — MOCK.

    O embedding gerado é aleatório e `store_embedding` só registra em
    log (não escreve no pgvector). A escrita real é trabalho da Etapa 5.
    """
    image_bytes = await image.read()
    embedding = await service.extract_embedding(image_bytes)
    passed, liveness_score = await service.verify_liveness(image_bytes)
    await service.store_embedding(user_id, embedding, liveness_score, passed)
    return BiometricResult(
        user_id=user_id,
        embedding_dim=len(embedding),
        quality_score=liveness_score,
        liveness_verified=passed,
        liveness_score=liveness_score,
        mock=True,
    )


@router.post("/verify", response_model=BiometricResult)
async def verify_face(
    image: UploadFile = File(...),
    service=Depends(get_biometrics_service),
    current_user: dict = Depends(get_current_user),
):
    """Verifica um rosto contra os embeddings — MOCK.

    `match_face` devolve um usuário fictício ("u_demo_001") na maioria
    das vezes. Não é verificação de identidade.
    """
    image_bytes = await image.read()
    embedding = await service.extract_embedding(image_bytes)
    match = await service.match_face(embedding)
    return BiometricResult(
        embedding_dim=len(embedding),
        matched_user_id=match[0] if match else None,
        similarity=match[1] if match else None,
        mock=True,
    )


@router.post("/liveness", response_model=BiometricResult)
async def check_liveness(
    image: UploadFile = File(...),
    service=Depends(get_biometrics_service),
    current_user: dict = Depends(get_current_user),
):
    """Anti-spoofing (liveness) — MOCK (score aleatório 0,88–0,99)."""
    image_bytes = await image.read()
    passed, score = await service.verify_liveness(image_bytes)
    return BiometricResult(
        liveness_verified=passed,
        liveness_score=score,
        mock=True,
    )
