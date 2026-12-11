"""
Clyro Med v3.0 — endpoints de Storage (Etapa 5, Trilha 2, B2/B4).

Montado em /api/v1/storage. Buckets privados (ver migração
20261210_etapa5_storage.sql); acesso sempre por URL assinada.

- POST /avatar — upload do avatar (upsert; substitui o anterior)
  e persistência do caminho em users.avatar_url.
- GET /avatar-url — URL assinada (1 h) do avatar do usuário.
- POST /documents — upload de documento clínico com redação de
  PII: preenche pii_found, redaction e redacted_paths em
  clinical_documents. Documento de texto é redigido e a cópia
  redigida vai para clinical-documents/<patient>/redacted/;
  PDF/imagem fica com redaction='nao_aplicada' e não pode ir
  para a IA até redação manual/OCR.
- GET /documents — lista os documentos acessíveis ao usuário.
- GET /documents/{id}/ai-safe — só os caminhos redigidos (ou 409
  quando a redação não foi aplicada); o original nunca sai por aqui.

Autorização (server-side, service_role contorna o RLS):
avatar — próprio usuário ou ADMIN; documento — o paciente
(patient_uuid = users.id), médico com consulta do paciente,
cuidador ou ADMIN (via can_access_patient no banco).
"""
import logging
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status

from app.api.v1.endpoints.deps import get_current_user
from app.core.supabase_client import require_supabase_client
from app.services.document_service import (
    get_ai_safe_paths,
    is_redactable,
    redact_text,
)
from app.services.storage_service import (
    AVATAR_MIME_TYPES,
    CLINICAL_DOC_MAX_BYTES,
    CLINICAL_DOC_MIME_TYPES,
    StorageError,
    StorageService,
    clinical_original_path,
    clinical_redacted_path,
    get_storage_service,
)

logger = logging.getLogger(__name__)
router = APIRouter()


def _can_access_patient(client, user_id: str, patient_uuid: str, role: str | None) -> bool:
    """can_access_patient do banco (próprio, cuidador, médico, ADMIN)."""
    if user_id == patient_uuid or role == "ADMIN":
        return True
    try:
        res = client.rpc(
            "can_access_patient", {"_user_id": user_id, "_patient_uuid": patient_uuid}
        ).execute()
        return bool(res.data)
    except Exception as exc:  # noqa: BLE001 - sem RPC, nega por padrão
        logger.warning(f"can_access_patient falhou: {exc}")
        return False


@router.post("/avatar")
async def upload_avatar(
    image: UploadFile = File(...),
    service: StorageService = Depends(get_storage_service),
    current_user: dict = Depends(get_current_user),
):
    """Upload do avatar: grava no bucket `avatars` (upsert) e persiste
    o caminho em users.avatar_url. O avatar anterior é substituído."""
    if (image.content_type or "") not in AVATAR_MIME_TYPES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Tipo de imagem não permitido: {image.content_type}. Use JPEG, PNG ou WebP.",
        )
    data = await image.read()
    try:
        path = service.upload_avatar(
            current_user["user_id"], data, image.filename or "avatar.jpg",
            image.content_type or "image/jpeg",
        )
    except StorageError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)
        ) from exc
    return {"user_id": current_user["user_id"], "avatar_path": path}


@router.get("/avatar-url")
async def get_avatar_url(
    user_id: str | None = None,
    service: StorageService = Depends(get_storage_service),
    current_user: dict = Depends(get_current_user),
):
    """URL assinada (1 h) do avatar. Sem avatar, 404 honesto."""
    target_id = user_id or current_user["user_id"]
    if target_id != current_user["user_id"] and current_user.get("role") != "ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Avatar só pode ser acessado pelo próprio usuário ou por ADMIN.",
        )
    client = require_supabase_client()
    try:
        res = (
            client.table("users").select("avatar_url").eq("id", target_id).single().execute()
        )
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Usuário não encontrado.") from exc
    avatar_path = (res.data or {}).get("avatar_url")
    if not avatar_path or not avatar_path.startswith("avatars/"):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Avatar não cadastrado.")
    try:
        url = service.create_signed_url("avatars", avatar_path[len("avatars/"):])
    except StorageError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)
        ) from exc
    return {"user_id": target_id, "avatar_url": url, "expires_in_seconds": 3600}


@router.post("/documents")
async def upload_clinical_document(
    patient_uuid: str = Form(...),
    doc_type: str = Form(...),
    file: UploadFile = File(...),
    service: StorageService = Depends(get_storage_service),
    current_user: dict = Depends(get_current_user),
):
    """Upload de documento clínico com redação de PII.

    Grava o original em clinical-documents/<patient>/original/ e,
    quando o arquivo é de texto, a cópia redigida em
    .../redacted/; a linha em clinical_documents carrega pii_found,
    redaction e redacted_paths. PDF/imagem: redaction fica
    'nao_aplicada' e o documento não pode ir para a IA.
    """
    client = require_supabase_client()
    if not _can_access_patient(client, current_user["user_id"], patient_uuid, current_user.get("role")):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Sem acesso aos documentos deste paciente.",
        )
    mime = file.content_type or service.guess_mime_type(file.filename or "")
    if mime not in CLINICAL_DOC_MIME_TYPES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Tipo de arquivo não permitido: {mime}.",
        )
    data = await file.read()
    if len(data) > CLINICAL_DOC_MAX_BYTES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Arquivo excede o limite de 20 MB.",
        )
    if not data:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Arquivo vazio."
        )
    doc_id = str(uuid4())
    filename = file.filename or f"documento-{doc_id}"
    original_path = clinical_original_path(patient_uuid, doc_id, filename)
    try:
        service.upload("clinical-documents", original_path, data, mime)
    except StorageError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)
        ) from exc
    pii_found: list[dict] = []
    redaction = "nao_aplicada"
    redacted_paths: list[str] = []
    if is_redactable(filename, mime):
        try:
            text = data.decode("utf-8")
        except UnicodeDecodeError:
            text = None
        if text is not None:
            result = redact_text(text)
            pii_found = result.pii_found
            redaction = result.redaction
            redacted_path = clinical_redacted_path(patient_uuid, doc_id, "txt")
            try:
                service.upload(
                    "clinical-documents", redacted_path,
                    result.redacted_text.encode("utf-8"), "text/plain",
                )
                redacted_paths = [f"clinical-documents/{redacted_path}"]
            except StorageError as exc:
                logger.error(f"Falha ao gravar cópia redigida de {doc_id}: {exc}")
                redaction = "nao_aplicada"
                redacted_paths = []
    try:
        res = (
            client.table("clinical_documents")
            .insert(
                {
                    "patient_uuid": patient_uuid,
                    "doc_type": doc_type,
                    "file_name": filename,
                    "storage_path": f"clinical-documents/{original_path}",
                    "mime_type": mime,
                    "status": "pendente",
                    "redacted_paths": redacted_paths,
                    "pii_found": pii_found,
                    "redaction": redaction,
                    "uploaded_by": current_user["user_id"],
                }
            )
            .execute()
        )
    except Exception as exc:  # noqa: BLE001
        logger.error(f"Falha ao registrar documento {doc_id}: {exc}")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Arquivo gravado, mas não foi possível registrar o documento.",
        ) from exc
    row = (res.data or [{}])[0]
    return {
        "id": row.get("id"),
        "patient_uuid": patient_uuid,
        "doc_type": doc_type,
        "file_name": filename,
        "storage_path": row.get("storage_path"),
        "redaction": redaction,
        "pii_found": pii_found,
        "redacted_paths": redacted_paths,
        "ai_safe": bool(redacted_paths),
    }


@router.get("/documents")
async def list_clinical_documents(
    patient_uuid: str,
    current_user: dict = Depends(get_current_user),
):
    """Lista documentos do paciente (sem expor o conteúdo original)."""
    client = require_supabase_client()
    if not _can_access_patient(client, current_user["user_id"], patient_uuid, current_user.get("role")):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Sem acesso aos documentos deste paciente.",
        )
    res = (
        client.table("clinical_documents")
        .select("id, patient_uuid, doc_type, file_name, mime_type, status, redaction, pii_found, redacted_paths, created_at")
        .eq("patient_uuid", patient_uuid)
        .order("created_at", desc=True)
        .execute()
    )
    return {"patient_uuid": patient_uuid, "documents": res.data or []}


@router.get("/documents/{document_id}/ai-safe")
async def get_document_ai_safe_paths(
    document_id: str,
    current_user: dict = Depends(get_current_user),
):
    """Caminhos redigidos de um documento, para envio à IA.

    409 quando a redação não foi aplicada — o original nunca é
    devolvido por este endpoint.
    """
    client = require_supabase_client()
    try:
        res = (
            client.table("clinical_documents").select("*").eq("id", document_id).single().execute()
        )
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Documento não encontrado.") from exc
    doc = res.data or {}
    if not _can_access_patient(client, current_user["user_id"], str(doc.get("patient_uuid")), current_user.get("role")):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Sem acesso aos documentos deste paciente.",
        )
    try:
        paths = get_ai_safe_paths(doc)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    return {"document_id": document_id, "redacted_paths": paths}
