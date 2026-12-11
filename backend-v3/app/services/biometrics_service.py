"""
Clyro Med v3.0 — biometria real (Etapa 5, Trilha 2, B3 + A2).

Extração real de embedding com InsightFace (ArcFace 512-dim,
`buffalo_l`) e match pelo RPC `match_face_embedding` do pgvector.
Persistência em `face_embeddings` e `liveness_checks`; `users`
só recebe `face_embedding_id` + `biometric_verified = true` depois
de liveness APROVADA e embedding gravado — nunca antes.

Sem mock: sem embedding aleatório, sem score aleatório, nenhuma
resposta carrega `mock: true`. Quando o modelo não está disponível
(InsightFace/OpenCV não instalados no servidor), os métodos
levantam `BiometricsUnavailable` e os endpoints respondem 503
honestamente, em vez de fingir uma verificação.

Liveness — limitação declarada: com UMA imagem estática só é
possível verificar presença/qualidade (rosto único e nítido,
tamanho mínimo, brilho dentro da faixa). Isso NÃO é anti-spoofing
certificado contra foto/vídeo replay; o método fica registrado
como `image_quality_presence` e o anti-spoofing ativo/passivo
completo (desafio de piscar/virar a cabeça, sequência de frames)
é trabalho posterior. A pontuação é determinística a partir das
métricas medidas — nunca aleatória.
"""
import logging

from fastapi import Depends

from app.core.config import Settings, get_settings
from app.core.supabase_client import require_supabase_client
from app.services.storage_service import StorageService

logger = logging.getLogger(__name__)


class NoFaceDetectedError(ValueError):
    pass


class MultipleFacesError(ValueError):
    pass


class BiometricsUnavailable(RuntimeError):
    """Modelo de face indisponível no servidor (vira 503)."""


class LivenessFailedError(ValueError):
    """Liveness reprovada — carrega (score, details)."""

    def __init__(self, score: float, details: dict):
        super().__init__(f"Liveness reprovada (score {score:.2f}).")
        self.score = score
        self.details = details


def _load_face_models():
    """InsightFace lazy — importar no boot quebraria o servidor sem GPU/libs."""
    try:
        import cv2  # noqa: F401
        import insightface
        import numpy as np  # noqa: F401
    except ImportError as exc:
        raise BiometricsUnavailable(
            "Extração facial indisponível no servidor "
            "(InsightFace/OpenCV não instalados)."
        ) from exc
    analyzer = insightface.app.FaceAnalysis(name="buffalo_l")
    analyzer.prepare(ctx_id=-1, det_size=(640, 640))  # CPU
    return analyzer


class BiometricsService:
    def __init__(self, settings: Settings):
        self.settings = settings
        self.dim = settings.face_embedding_dim
        self._analyzer = None

    @property
    def analyzer(self):
        if self._analyzer is None:
            self._analyzer = _load_face_models()
        return self._analyzer

    @staticmethod
    def _decode(image_bytes: bytes):
        try:
            import cv2
            import numpy as np
        except ImportError as exc:
            raise BiometricsUnavailable(
                "Extração facial indisponível no servidor (OpenCV não instalado)."
            ) from exc
        nparr = np.frombuffer(image_bytes, np.uint8)
        img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        if img is None:
            raise ValueError("Imagem inválida ou formato não suportado.")
        return img

    def _detect_single_face(self, image_bytes: bytes):
        img = self._decode(image_bytes)
        faces = self.analyzer.get(img)
        if not faces:
            raise NoFaceDetectedError("Nenhum rosto detectado na imagem.")
        if len(faces) > 1:
            raise MultipleFacesError("Mais de um rosto detectado na imagem.")
        return img, faces[0]

    async def extract_embedding(self, image_bytes: bytes) -> list[float]:
        """Embedding ArcFace 512-dim normalizado do único rosto da imagem."""
        _, face = self._detect_single_face(image_bytes)
        embedding = face.embedding
        norm = float((embedding**2).sum() ** 0.5)
        if norm == 0:
            raise ValueError("Embedding inválido (norma zero).")
        return (embedding / norm).tolist()

    async def verify_liveness(self, image_bytes: bytes) -> tuple[bool, float, dict]:
        """Liveness por presença/qualidade (ver docstring do módulo).

        Métricas: rosto único; área do rosto >= 5% da imagem;
        nitidez (variância do Laplaciano >= 50); brilho médio em
        [40, 235]. Score = média ponderada das métricas normalizadas.
        """
        import cv2

        img, face = self._detect_single_face(image_bytes)
        h, w = img.shape[:2]
        x1, y1, x2, y2 = [int(v) for v in face.bbox]
        face_area = max(0, (x2 - x1) * (y2 - y1)) / float(h * w)
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        sharpness = float(cv2.Laplacian(gray, cv2.CV_64F).var())
        brightness = float(gray.mean())
        details = {
            "method": "image_quality_presence",
            "anti_spoof": "limited",
            "face_area_fraction": round(face_area, 4),
            "sharpness": round(sharpness, 2),
            "brightness": round(brightness, 2),
        }
        score = (
            0.4 * min(1.0, face_area / 0.25)
            + 0.3 * min(1.0, sharpness / 100.0)
            + 0.3 * (1.0 if 40 <= brightness <= 235 else 0.0)
        )
        passed = (
            face_area >= 0.05
            and sharpness >= 50.0
            and 40 <= brightness <= 235
            and score >= self.settings.liveness_threshold
        )
        return passed, round(score, 4), details

    async def store_embedding(
        self, user_id: str, embedding: list[float], quality: float, liveness: bool
    ) -> str:
        """Upsert em face_embeddings; devolve o id do embedding."""
        if len(embedding) != self.dim:
            raise ValueError(f"Embedding deve ter {self.dim} dimensões.")
        client = require_supabase_client()
        res = (
            client.table("face_embeddings")
            .upsert(
                {
                    "user_id": user_id,
                    "embedding": embedding,
                    "quality_score": quality,
                    "liveness_verified": liveness,
                },
                on_conflict="user_id",
            )
            .execute()
        )
        rows = res.data or []
        if not rows:
            raise RuntimeError("Falha ao gravar o embedding.")
        return str(rows[0]["id"])

    async def record_liveness_check(
        self,
        user_id: str,
        selfie_path: str,
        score: float,
        passed: bool,
        face_embedding_id: str | None = None,
    ) -> str:
        """Grava a prova de vida em liveness_checks; devolve o id.

        O schema da Etapa 4 exige document_path NOT NULL; no fluxo
        de cadastro por selfie não há documento — document_path recebe
        o mesmo caminho da selfie (verificação govbr/ICP de documento
        está fora do escopo da Etapa 5).
        """
        client = require_supabase_client()
        res = (
            client.table("liveness_checks")
            .insert(
                {
                    "user_id": user_id,
                    "face_embedding_id": face_embedding_id,
                    "selfie_path": selfie_path,
                    "document_path": selfie_path,
                    "score": score,
                    "status": "aprovado" if passed else "reprovado",
                }
            )
            .execute()
        )
        rows = res.data or []
        if not rows:
            raise RuntimeError("Falha ao gravar o liveness_check.")
        return str(rows[0]["id"])

    async def mark_biometric_verified(self, user_id: str, face_embedding_id: str) -> None:
        """Só chamar após liveness aprovada + embedding gravado."""
        client = require_supabase_client()
        client.table("users").update(
            {"biometric_verified": True, "face_embedding_id": face_embedding_id}
        ).eq("id", user_id).execute()

    async def match_face(
        self, embedding: list[float], threshold: float | None = None
    ) -> tuple[str, float] | None:
        """Match pelo RPC match_face_embedding (só embeddings com
        liveness_verified = true, ver supabase/schema.sql)."""
        client = require_supabase_client()
        res = client.rpc(
            "match_face_embedding",
            {
                "query_embedding": embedding,
                "match_threshold": threshold or self.settings.face_match_threshold,
                "match_count": 1,
            },
        ).execute()
        rows = res.data or []
        if not rows:
            return None
        return str(rows[0]["user_id"]), float(rows[0]["similarity"])

    async def enroll_with_liveness(
        self, user_id: str, image_bytes: bytes
    ) -> dict:
        """Enroll completo: liveness -> embedding -> persistência ->
        biometric_verified. Falha de liveness aborta tudo (422 no
        endpoint) sem gravar embedding nem marcar verificação."""
        storage = StorageService()
        mime = "image/png" if image_bytes[:8] == b"\x89PNG\r\n\x1a\n" else "image/jpeg"
        ext = "png" if mime == "image/png" else "jpg"
        selfie_path = storage.liveness_selfie_path(user_id, ext)
        # A selfie é gravada no Storage antes da checagem para que o
        # liveness_check tenha um caminho auditável mesmo reprovado.
        storage.upload("avatars", selfie_path, image_bytes, mime)
        passed, score, details = await self.verify_liveness(image_bytes)
        if not passed:
            check_id = await self.record_liveness_check(user_id, selfie_path, score, False)
            raise LivenessFailedError(score, {**details, "liveness_check_id": check_id})
        embedding = await self.extract_embedding(image_bytes)
        embedding_id = await self.store_embedding(user_id, embedding, score, True)
        check_id = await self.record_liveness_check(
            user_id, selfie_path, score, True, face_embedding_id=embedding_id
        )
        await self.mark_biometric_verified(user_id, embedding_id)
        return {
            "user_id": user_id,
            "embedding_dim": len(embedding),
            "quality_score": score,
            "liveness_verified": True,
            "liveness_score": score,
            "liveness_check_id": check_id,
            "face_embedding_id": embedding_id,
        }


def get_biometrics_service(settings: Settings = Depends(get_settings)) -> BiometricsService:
    return BiometricsService(settings)
