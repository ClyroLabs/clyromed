"""
Clyro Med v3.0 — endpoints de biometria (Etapa 5, Trilha 2, B3).

Montado em /api/v1/biometrics. Extração real de embedding
(InsightFace/ArcFace), match pelo RPC `match_face_embedding` e
liveness com persistência em `liveness_checks`.

Sem mock: nenhuma resposta carrega `mock: true`. Sem modelo no
servidor, os endpoints respondem 503. `biometric_verified` só é
marcado true pelo enroll, após liveness aprovada + embedding
gravado; falha de liveness responde 422 e não marca nada.

Autorização: enroll/liveness só do próprio usuário (ou ADMIN);
verify só do próprio usuário — o match devolve o user_id sem
expor embeddings.
"""
import logging

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status

from app.api.v1.endpoints.deps import get_current_user
from app.services.biometrics_service import (
    BiometricsUnavailable,
    LivenessFailedError,
    MultipleFacesError,
    NoFaceDetectedError,
    get_biometrics_service,
)
from app.services.storage_service import StorageService

logger = logging.getLogger(__name__)
router = APIRouter()

MAX_IMAGE_BYTES = 5 * 1024 * 1024
ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp"}


def _require_self_or_admin(user_id: str, current_user: dict) -> None:
    if user_id != current_user["user_id"] and current_user.get("role") != "ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Biometria só pode ser gerenciada pelo próprio usuário ou por ADMIN.",
        )


async def _read_image(image: UploadFile) -> bytes:
    if (image.content_type or "") not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Tipo de imagem não permitido: {image.content_type}. Use JPEG, PNG ou WebP.",
        )
    data = await image.read()
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Imagem excede o limite de 5 MB.",
        )
    if not data:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Imagem vazia.",
        )
    return data


@router.post("/enroll")
async def enroll_face(
    user_id: str = Form(...),
    image: UploadFile = File(...),
    service=Depends(get_biometrics_service),
    current_user: dict = Depends(get_current_user),
):
    """Cadastra a biometria: liveness -> embedding -> persistência.

    Só marca `biometric_verified = true` após liveness aprovada e
    embedding gravado em `face_embeddings`. Liveness reprovada:
    422, sem gravar embedding e sem marcar verificação.
    """
    _require_self_or_admin(user_id, current_user)
    image_bytes = await _read_image(image)
    try:
        return await service.enroll_with_liveness(user_id, image_bytes)
    except LivenessFailedError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "message": "Liveness reprovada: verificação biométrica não marcada.",
                "liveness_score": exc.score,
                "details": exc.details,
            },
        ) from exc
    except (NoFaceDetectedError, MultipleFacesError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)
        ) from exc
    except BiometricsUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc


@router.post("/verify")
async def verify_face(
    image: UploadFile = File(...),
    service=Depends(get_biometrics_service),
    current_user: dict = Depends(get_current_user),
):
    """Verifica um rosto contra os embeddings gravados (RPC pgvector).

    Devolve o user_id correspondente e a similaridade, ou
    matched_user_id null quando não há match acima do limiar.
    """
    image_bytes = await _read_image(image)
    try:
        embedding = await service.extract_embedding(image_bytes)
        match = await service.match_face(embedding)
    except (NoFaceDetectedError, MultipleFacesError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)
        ) from exc
    except BiometricsUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc
    return {
        "user_id": current_user["user_id"],
        "embedding_dim": len(embedding),
        "matched_user_id": match[0] if match else None,
        "similarity": match[1] if match else None,
    }


@router.post("/liveness")
async def check_liveness(
    image: UploadFile = File(...),
    user_id: str | None = Form(None),
    service=Depends(get_biometrics_service),
    current_user: dict = Depends(get_current_user),
):
    """Prova de vida: grava a selfie no Storage e o resultado em
    `liveness_checks` (status aprovado/reprovado).

    Este endpoint NÃO marca `biometric_verified` — só o enroll faz
    isso, após gravar o embedding. Use-o no cadastro para dar o
    feedback de liveness antes do enroll final.
    """
    target_id = user_id or current_user["user_id"]
    _require_self_or_admin(target_id, current_user)
    image_bytes = await _read_image(image)
    storage = StorageService()
    mime = "image/png" if image_bytes[:8] == b"\x89PNG\r\n\x1a\n" else "image/jpeg"
    ext = "png" if mime == "image/png" else "jpg"
    selfie_path = storage.liveness_selfie_path(target_id, ext)
    try:
        storage.upload("avatars", selfie_path, image_bytes, mime)
        passed, score, details = await service.verify_liveness(image_bytes)
    except (NoFaceDetectedError, MultipleFacesError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)
        ) from exc
    except BiometricsUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc
    check_id = await service.record_liveness_check(target_id, selfie_path, score, passed)
    return {
        "user_id": target_id,
        "liveness_check_id": check_id,
        "liveness_verified": passed,
        "liveness_score": score,
        "selfie_path": f"avatars/{selfie_path}",
        "details": details,
    }
