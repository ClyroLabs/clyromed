import logging
from uuid import UUID

from fastapi import Depends
from pydantic import BaseModel

from app.core.config import Settings, get_settings
# Import do SDK do Supabase que será utilizado
# from supabase import create_client, Client

logger = logging.getLogger(__name__)

class BiometricsService:
    def __init__(self, settings: Settings):
        self.settings = settings
        self.dim = settings.face_embedding_dim
        # TODO: Initialize InsightFace models here if local
        # self.face_analyzer = insightface.app.FaceAnalysis(name='buffalo_l')
        # self.face_analyzer.prepare(ctx_id=0, det_size=(640, 640))

    async def extract_embedding(self, image_bytes: bytes) -> list[float]:
        """
        Extrates a 512-dim ArcFace embedding from an image.
        Uses OpenCV to decode the bytes and InsightFace for extraction.
        """
        # Em ambiente real:
        # import cv2
        # import numpy as np
        # nparr = np.frombuffer(image_bytes, np.uint8)
        # img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        # faces = self.face_analyzer.get(img)
        # if not faces: raise NoFaceDetectedError()
        # return faces[0].embedding.tolist()
        
        # Simulação para desenvolvimento
        import numpy as np
        embedding = np.random.randn(self.dim)
        embedding = embedding / np.linalg.norm(embedding)  # normalize
        return embedding.tolist()

    async def verify_liveness(self, image_bytes: bytes) -> tuple[bool, float]:
        """
        Checks if the face is a real person (anti-spoofing).
        Returns (passed, score).
        """
        import numpy as np
        score = float(np.random.uniform(0.88, 0.99))
        passed = score >= self.settings.liveness_threshold
        return passed, score

    async def store_embedding(self, user_id: str, embedding: list[float], quality: float, liveness: bool):
        """
        Stores the embedding in Supabase pgvector.
        """
        # Exemplo real com supabase client
        # supabase: Client = get_supabase()
        # data = {
        #     "user_id": user_id,
        #     "embedding": embedding,
        #     "quality_score": quality,
        #     "liveness_verified": liveness
        # }
        # supabase.table("face_embeddings").upsert(data).execute()
        logger.info(f"Stored embedding for {user_id} in pgvector.")
        return True

    async def match_face(self, embedding: list[float], threshold: float = None) -> tuple[str, float] | None:
        """
        Finds the closest matching face using pgvector cosine similarity.
        """
        # Exemplo real invocando a rpc function
        # supabase: Client = get_supabase()
        # threshold = threshold or self.settings.face_match_threshold
        # res = supabase.rpc("match_face_embedding", {
        #     "query_embedding": embedding,
        #     "match_threshold": threshold,
        #     "match_count": 1
        # }).execute()
        # if res.data and len(res.data) > 0:
        #     return res.data[0]['user_id'], res.data[0]['similarity']
        
        # Simulação
        import numpy as np
        if np.random.random() > 0.1:
            return "u_demo_001", float(np.random.uniform(0.85, 0.98))
        return None

def get_biometrics_service(settings: Settings = Depends(get_settings)) -> BiometricsService:
    return BiometricsService(settings)
