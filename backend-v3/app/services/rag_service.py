import logging
from typing import Dict, Any
import datetime
import os

logger = logging.getLogger(__name__)

class CognitiveScaffoldService:
    """
    RAG & Hot Cache para Sinais Vitais.
    """
    def __init__(self):
        self._time_series_cache = {}
        # Load local RAG Markdown
        self._guidelines_text = "Base de dados clínica indisponível."
        try:
            rag_path = os.path.join(os.path.dirname(__file__), "..", "data", "clinical_guidelines.md")
            with open(rag_path, "r", encoding="utf-8") as f:
                self._guidelines_text = f.read()
        except Exception as e:
            logger.error(f"Failed to load RAG guidelines: {e}")

        self._rag_fhir_mock = {
            "patient-123": {
                "medications": ["Atenolol 50mg (Betabloqueador)"],
                "conditions": ["Alzheimer Fase Moderada", "Hipertensão"],
                "recent_interventions": ["Ajuste de dose cardiológica há 15 dias"]
            }
        }

    def store_vital_sign(self, patient_id: str, vitals: Dict[str, Any]):
        if patient_id not in self._time_series_cache:
            self._time_series_cache[patient_id] = []
        record = {
            "timestamp": datetime.datetime.utcnow().isoformat(),
            "data": vitals
        }
        self._time_series_cache[patient_id].append(record)
        self._time_series_cache[patient_id] = self._time_series_cache[patient_id][-50:]

    def get_patient_context(self, patient_id: str) -> Dict[str, Any]:
        history = self._rag_fhir_mock.get(patient_id, {"medications": [], "conditions": []})
        recent_vitals = self._time_series_cache.get(patient_id, [])
        return {
            "fhir_history": history,
            "hot_cache_vitals_count": len(recent_vitals),
            "latest_vitals": recent_vitals[-1] if recent_vitals else None,
            "rag_clinical_guidelines": self._guidelines_text
        }

def get_cognitive_scaffold() -> CognitiveScaffoldService:
    return CognitiveScaffoldService()
