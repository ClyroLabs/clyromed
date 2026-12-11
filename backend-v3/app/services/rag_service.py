"""
Clyro Med v3.0 — RAG e cache de sinais vitais (Etapa 5, A6).

O FHIR mock de um paciente ("patient-123", Atenolol/Alzheimer) foi
REMOVIDO: não existe mais nenhum prontuário fictício neste serviço.
O contexto do paciente agora vem de health_records REAIS no Supabase
e SÓ quando há consentimento registrado em user_consents
(purpose = 'tratamento_dados_saude', granted = true). Sem consentimento
— ou sem Supabase — o contexto traz só as diretrizes clínicas locais
(app/data/clinical_guidelines.md) e os vitais da sessão (hot cache),
nunca o histórico do paciente.

O cache em memória continua sendo só da sessão (últimos 50 registros);
a persistência de vitais é feita por POST /health/vitals
(tabela vital_signs_derived).
"""
import datetime
import logging
import os
from typing import Any

logger = logging.getLogger(__name__)

CONSENT_PURPOSE = "tratamento_dados_saude"


class CognitiveScaffoldService:
    """
    RAG & Hot Cache para Sinais Vitais.
    """

    def __init__(self):
        self._time_series_cache: dict[str, list[dict]] = {}
        self._guidelines_text = "Base de dados clínica indisponível."
        try:
            rag_path = os.path.join(os.path.dirname(__file__), "..", "data", "clinical_guidelines.md")
            with open(rag_path, "r", encoding="utf-8") as f:
                self._guidelines_text = f.read()
        except Exception as exc:  # noqa: BLE001
            logger.error(f"Falha ao carregar diretrizes RAG: {exc}.")

    def store_vital_sign(self, patient_id: str, vitals: dict[str, Any]):
        if patient_id not in self._time_series_cache:
            self._time_series_cache[patient_id] = []
        record = {
            "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "data": vitals,
        }
        self._time_series_cache[patient_id].append(record)
        self._time_series_cache[patient_id] = self._time_series_cache[patient_id][-50:]

    def has_health_data_consent(self, patient_id: str) -> bool:
        """Consentimento para uso dos dados de saúde (user_consents)."""
        try:
            from app.core.supabase_client import get_supabase_client

            client = get_supabase_client()
        except Exception:  # noqa: BLE001
            return False
        if client is None:
            return False
        try:
            res = (
                client.table("user_consents")
                .select("granted")
                .eq("user_id", patient_id)
                .eq("purpose", CONSENT_PURPOSE)
                .order("created_at", desc=True)
                .limit(1)
                .execute()
            )
            rows = res.data or []
            return bool(rows and rows[0].get("granted"))
        except Exception as exc:  # noqa: BLE001
            logger.warning(f"RAG: leitura de consentimento falhou ({exc}).")
            return False

    def _real_health_records(self, patient_id: str, limit: int = 20) -> list[dict]:
        """health_records reais do paciente (sem consentimento, não chamar)."""
        from app.core.supabase_client import get_supabase_client

        client = get_supabase_client()
        if client is None:
            return []
        try:
            res = (
                client.table("health_records")
                .select("id,record_type,data,risk_score,risk_factors,created_at")
                .eq("user_id", patient_id)
                .order("created_at", desc=True)
                .limit(limit)
                .execute()
            )
            return res.data or []
        except Exception as exc:  # noqa: BLE001
            logger.warning(f"RAG: leitura de health_records falhou ({exc}).")
            return []

    def get_patient_context(self, patient_id: str) -> dict[str, Any]:
        """Contexto do paciente: prontuário real com consentimento.

        Sem consentimento, `health_records` vem vazio e
        `consent_granted` = False — o reasoning_node usa só as
        diretrizes e os vitais da sessão.
        """
        consent = self.has_health_data_consent(patient_id)
        records = self._real_health_records(patient_id) if consent else []
        recent_vitals = self._time_series_cache.get(patient_id, [])
        conditions: list[str] = []
        medications: list[str] = []
        for record in records:
            data = record.get("data") or {}
            conditions.extend(data.get("conditions") or [])
            medications.extend(data.get("medications") or [])
        return {
            "consent_granted": consent,
            "fhir_history": {
                "medications": sorted(set(medications)),
                "conditions": sorted(set(conditions)),
                "recent_records": records,
            },
            "hot_cache_vitals_count": len(recent_vitals),
            "latest_vitals": recent_vitals[-1] if recent_vitals else None,
            "rag_clinical_guidelines": self._guidelines_text,
        }


def get_cognitive_scaffold() -> CognitiveScaffoldService:
    return CognitiveScaffoldService()
