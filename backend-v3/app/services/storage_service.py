"""
Clyro Med v3.0 — serviço de Storage (Etapa 5, Trilha 2, B1/B2/B4).

Acesso server-side aos buckets privados `avatars` e
`clinical-documents` (migração 20261210_etapa5_storage.sql) via
client Supabase com service_role. O enforcement de papéis é feito
aqui, endpoint a endpoint (o service_role contorna o RLS): dono
lê/escreve o próprio, médico lê os dos seus pacientes
(can_access_patient, via tabela consultations/patients), ADMIN tudo.

Regras:
- Nenhum bucket é público; o acesso é sempre por URL assinada
  (expiração curta, 1 h por padrão).
- `users.avatar_url` guarda o CAMINHO no bucket
  ("avatars/<user_id>/avatar.jpg"), nunca uma URL assinada (que
  expira) nem base64. O avatar antigo é substituído (upsert no
  mesmo caminho), não duplicado.
- Uploads validados por tamanho e MIME antes de qualquer escrita.
"""
import logging
import mimetypes
from uuid import uuid4

from app.core.supabase_client import require_supabase_client

logger = logging.getLogger(__name__)

AVATARS_BUCKET = "avatars"
CLINICAL_DOCS_BUCKET = "clinical-documents"

AVATAR_MAX_BYTES = 5 * 1024 * 1024
CLINICAL_DOC_MAX_BYTES = 20 * 1024 * 1024
AVATAR_MIME_TYPES = {"image/jpeg", "image/png", "image/webp"}
CLINICAL_DOC_MIME_TYPES = {
    "application/pdf",
    "image/jpeg",
    "image/png",
    "image/webp",
    "text/plain",
    "text/markdown",
    "text/csv",
}

SIGNED_URL_EXPIRY_SECONDS = 3600  # 1 h


class StorageError(ValueError):
    """Erro de validação/Storage com mensagem segura para o cliente."""


def avatar_path(user_id: str, filename: str) -> str:
    """Caminho canônico do avatar: <user_id>/avatar.<ext> (upsert)."""
    ext = (filename.rsplit(".", 1)[-1].lower() if "." in filename else "jpg")
    ext = ext if ext in {"jpg", "jpeg", "png", "webp"} else "jpg"
    return f"{user_id}/avatar.{ext}"


def liveness_selfie_path(user_id: str, ext: str = "jpg") -> str:
    """Caminho da selfie de liveness: <user_id>/liveness/<uuid>.<ext>."""
    ext = ext if ext in {"jpg", "jpeg", "png", "webp"} else "jpg"
    return f"{user_id}/liveness/{uuid4()}.{ext}"


def clinical_original_path(patient_uuid: str, doc_id: str, filename: str) -> str:
    return f"{patient_uuid}/original/{doc_id}/{filename}"


def clinical_redacted_path(patient_uuid: str, doc_id: str, ext: str = "txt") -> str:
    return f"{patient_uuid}/redacted/{doc_id}.{ext}"


class StorageService:
    """Upload/download/URL assinada nos buckets privados."""

    def _validate(self, data: bytes, mime_type: str, max_bytes: int, allowed: set[str]) -> None:
        if not data:
            raise StorageError("Arquivo vazio.")
        if len(data) > max_bytes:
            raise StorageError(f"Arquivo excede o limite de {max_bytes // (1024 * 1024)} MB.")
        if mime_type not in allowed:
            raise StorageError(f"Tipo de arquivo não permitido: {mime_type}.")

    def upload(self, bucket: str, path: str, data: bytes, mime_type: str, upsert: bool = False) -> str:
        client = require_supabase_client()
        try:
            client.storage.from_(bucket).upload(
                path, data,
                {"content-type": mime_type, "upsert": "true" if upsert else "false"},
            )
        except Exception as exc:  # noqa: BLE001 - erro do Storage vira 502/500 no endpoint
            logger.error(f"Falha no upload para {bucket}/{path}: {exc}")
            raise StorageError("Falha ao gravar o arquivo no Storage.") from exc
        return f"{bucket}/{path}"

    def upload_avatar(self, user_id: str, data: bytes, filename: str, mime_type: str) -> str:
        """Grava (upsert) o avatar e persiste o caminho em users.avatar_url.

        Retorna o caminho armazenado. O avatar anterior é substituído
        porque o caminho é fixo por usuário.
        """
        self._validate(data, mime_type, AVATAR_MAX_BYTES, AVATAR_MIME_TYPES)
        path = avatar_path(user_id, filename)
        self.upload(AVATARS_BUCKET, path, data, mime_type, upsert=True)
        client = require_supabase_client()
        try:
            client.table("users").update({"avatar_url": f"{AVATARS_BUCKET}/{path}"}).eq("id", user_id).execute()
        except Exception as exc:  # noqa: BLE001
            logger.error(f"Falha ao persistir avatar_url de {user_id}: {exc}")
            raise StorageError("Avatar gravado, mas não foi possível atualizar o perfil.") from exc
        return f"{AVATARS_BUCKET}/{path}"

    def create_signed_url(self, bucket: str, path: str, expires_in: int = SIGNED_URL_EXPIRY_SECONDS) -> str:
        client = require_supabase_client()
        try:
            res = client.storage.from_(bucket).create_signed_url(path, expires_in)
        except Exception as exc:  # noqa: BLE001
            logger.error(f"Falha ao assinar URL {bucket}/{path}: {exc}")
            raise StorageError("Não foi possível gerar a URL de acesso.") from exc
        url = res.get("signedURL") if isinstance(res, dict) else None
        if not url:
            raise StorageError("Não foi possível gerar a URL de acesso.")
        return url

    def download(self, bucket: str, path: str) -> bytes:
        client = require_supabase_client()
        try:
            return client.storage.from_(bucket).download(path)
        except Exception as exc:  # noqa: BLE001
            logger.error(f"Falha no download de {bucket}/{path}: {exc}")
            raise StorageError("Arquivo não encontrado no Storage.") from exc

    @staticmethod
    def guess_mime_type(filename: str) -> str:
        mime, _ = mimetypes.guess_type(filename)
        return mime or "application/octet-stream"


def get_storage_service() -> StorageService:
    return StorageService()
