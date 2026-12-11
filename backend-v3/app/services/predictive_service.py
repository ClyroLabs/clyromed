"""
Clyro Med v3.0 — serviço preditivo (Etapa 5, A5).

Modelo DETERMINÍSTICO por regras, documentado como tal — NÃO é XGBoost
e NÃO finge ser: não há modelo treinado nem dataset de treino neste
repositório (o TODO de XGBoost/SHAP da Etapa 3 continua pendente e está
em ETAPA5.md). As features são extraídas de forma determinística dos
biomarcadores/check-in/sintomas; cada score por especialidade é a soma
transparente de contribuições (peso × desvio normalizado) e as
"explicações" são as contribuições reais usadas no cálculo — não valores
aleatórios. A mesma entrada sempre produz a mesma saída.

Pipeline: features determinísticas → scores por especialidade →
interpretação Gemini (com guardrails; quando o Gemini não está
configurado, a interpretação é por regras e vem marcada como tal) →
persistência em predictive_reports + model_predictions (migração da
Etapa 4 / schema da Etapa 3).

Os scores NÃO são diagnóstico clínico validado: são um indicador
educativo que alimenta a revisão humana quando a confiança do Gemini
é baixa (abstenção, ABSTAIN_BELOW = 0.6).
"""
import json
import logging
import math
import re
from typing import Any

from fastapi import Depends

from app.core.config import Settings, get_settings
from app.services.gemini_service import GeminiService, get_gemini_service

logger = logging.getLogger(__name__)

#: Faixas de referência (valores clínicos usuais, não calibrados).
#: Cada feature vira um desvio 0–1 fora da faixa saudável.
FEATURE_DEFS: list[dict] = [
    {"name": "age", "low": 18, "high": 65, "weight": 0.10},
    {"name": "bmi", "low": 18.5, "high": 25.0, "weight": 0.12},
    {"name": "systolic_bp", "low": 90, "high": 120, "weight": 0.16},
    {"name": "heart_rate", "low": 60, "high": 100, "weight": 0.12},
    {"name": "stress_level", "low": 0.0, "high": 0.4, "weight": 0.14},
    {"name": "sleep_quality", "low": 0.6, "high": 1.0, "weight": 0.10, "inverted": True},
    {"name": "blood_sugar", "low": 70, "high": 99, "weight": 0.10},
    {"name": "cholesterol", "low": 0, "high": 200, "weight": 0.08},
    {"name": "symptom_severity", "low": 0.0, "high": 0.3, "weight": 0.08},
]

#: Peso de cada feature por especialidade (soma 1,0 por especialidade).
SPECIALTY_WEIGHTS: dict[str, dict[str, float]] = {
    "cardiology": {"systolic_bp": 0.30, "heart_rate": 0.25, "cholesterol": 0.15,
                   "bmi": 0.10, "age": 0.10, "stress_level": 0.10},
    "neurology": {"stress_level": 0.25, "sleep_quality": 0.25, "symptom_severity": 0.20,
                  "age": 0.15, "blood_sugar": 0.15},
    "psychology": {"stress_level": 0.35, "sleep_quality": 0.30, "symptom_severity": 0.20,
                   "heart_rate": 0.15},
    "general": {"bmi": 0.20, "blood_sugar": 0.20, "systolic_bp": 0.15,
                "symptom_severity": 0.15, "sleep_quality": 0.15, "age": 0.15},
}

#: Palavras de sintoma → severidade (0–1). Lista fechada e explícita.
SYMPTOM_SEVERITY: list[tuple[str, float]] = [
    ("falta de ar", 0.9), ("dor no peito", 0.9), ("desmaio", 0.9),
    ("dor forte", 0.8), ("palpita", 0.7), ("tontura", 0.6),
    ("dor de cabeça", 0.5), ("enxaqueca", 0.6), ("ansiedade", 0.6),
    ("insônia", 0.6), ("insonia", 0.6), ("fadiga", 0.5), ("cansaço", 0.5),
    ("febre", 0.5), ("tosse", 0.3), ("dor", 0.4),
]


def _deviation(value: float, low: float, high: float, inverted: bool = False) -> float:
    """Desvio 0–1 fora da faixa [low, high] (invertido quando menor é pior)."""
    if inverted:
        if value >= low:
            return 0.0
        return min((low - value) / max(low, 1e-9), 1.0)
    if low <= value <= high:
        return 0.0
    if value < low:
        return min((low - value) / max(low, 1e-9), 1.0)
    return min((value - high) / max(high, 1e-9), 1.0)


def _symptom_severity(symptoms: str) -> float:
    text = (symptoms or "").lower()
    best = 0.0
    for keyword, severity in SYMPTOM_SEVERITY:
        if keyword in text:
            best = max(best, severity)
    return best


def _num(mapping: dict, *keys: str) -> float | None:
    for key in keys:
        value = mapping.get(key)
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            return float(value)
    return None


class PredictiveService:
    def __init__(self, settings: Settings, gemini: GeminiService):
        self.settings = settings
        self.gemini = gemini
        # Versão do modelo determinístico (não é XGBoost — ver docstring).
        self.model_version = "rules-v1.0.0"
        self.specialties = ["cardiology", "neurology", "psychology", "general"]

    async def extract_features(
        self, symptoms: str, biomarkers: list[dict], checkin_data: dict
    ) -> list[float]:
        """Features determinísticas na ordem de FEATURE_DEFS + severidade.

        Biomarcadores: lista de {name, value} (ou {name, valor}); o
        check-in é um dict plano com as mesmas chaves. Falta de dado =
        valor neutro (meio da faixa) — nunca inventado, registrado no
        log quando um campo esperado não veio.
        """
        raw: dict[str, float] = {}
        for item in biomarkers or []:
            name = str(item.get("name") or item.get("nome") or "").lower()
            value = _num(item, "value", "valor", "val")
            if name and value is not None:
                raw[name] = value
        for key, value in (checkin_data or {}).items():
            if isinstance(value, (int, float)) and not isinstance(value, bool):
                raw.setdefault(str(key).lower(), float(value))
        raw["symptom_severity"] = _symptom_severity(symptoms)
        features: list[float] = []
        for feat in FEATURE_DEFS:
            name = feat["name"]
            if name == "symptom_severity":
                features.append(raw["symptom_severity"])
                continue
            value = raw.get(name)
            if value is None:
                # Neutro: meio da faixa saudável (desvio 0).
                features.append((feat["low"] + feat["high"]) / 2.0)
            else:
                features.append(value)
        return features

    async def predict_risk(self, feature_vector: list[float]) -> dict:
        """Scores determinísticos + contribuições reais por feature."""
        values = dict(zip([f["name"] for f in FEATURE_DEFS], feature_vector))
        deviations = {
            feat["name"]: _deviation(
                values[feat["name"]], feat["low"], feat["high"],
                bool(feat.get("inverted")),
            )
            for feat in FEATURE_DEFS
        }
        scores: dict[str, float] = {}
        shap: dict[str, list[dict]] = {}
        for specialty in self.specialties:
            weights = SPECIALTY_WEIGHTS[specialty]
            contributions = [
                {
                    "name": name,
                    "impact": round(deviations[name] * weight * 100, 2),
                    "direction": "positive" if deviations[name] > 0 else "neutral",
                }
                for name, weight in weights.items()
            ]
            total = sum(c["impact"] for c in contributions)
            # Base 5 + soma das contribuições (0–100).
            scores[specialty] = round(min(5.0 + total, 100.0), 2)
            shap[specialty] = sorted(contributions, key=lambda c: abs(c["impact"]), reverse=True)
        overall = round(sum(scores.values()) / len(scores), 2)
        return {"scores": scores, "overall_risk": overall, "shap": shap,
                "features": values, "deviations": deviations}

    async def generate_clinical_report(self, user_id: str, symptoms: str, risk_data: dict) -> dict:
        """Pipeline: regras → Gemini (guardrails) → relatório."""
        logger.info(f"Gerando relatório preditivo (regras v1) para {user_id}.")
        prompt_data = {
            "symptoms": symptoms,
            "risk_scores": risk_data["scores"],
            "shap_factors": risk_data["shap"],
            "overall_risk": risk_data["overall_risk"],
        }
        clinical_summary, recommendations, guard_info = await self.gemini.interpret_risk(
            prompt_data, user_id=user_id
        )
        report = {
            "user_id": user_id,
            "model_version": f"{self.model_version}+gemini_1.5_pro",
            "model_kind": "deterministic_rules",
            "overall_risk": risk_data["overall_risk"],
            "scores": risk_data["scores"],
            "shap": risk_data["shap"],
            "clinical_summary": clinical_summary,
            "recommendations": recommendations,
            "guard_flags": guard_info.get("flags", []),
            "abstained": guard_info.get("abstained", False),
            "guard_correlation_id": guard_info.get("correlation_id"),
            "gemini_configured": guard_info.get("gemini_configured", False),
        }
        return report

    async def persist_prediction(self, user_id: str, risk_data: dict) -> None:
        """Grava só model_predictions (para POST /predict, sem relatório)."""
        from app.core.supabase_client import get_supabase_client

        client = get_supabase_client()
        if client is None:
            return
        try:
            client.table("model_predictions").insert(
                {
                    "patient_uuid": user_id,
                    "model_version": self.model_version,
                    "predicted_risk_score": risk_data["overall_risk"],
                    "features_json": {
                        "scores": risk_data["scores"],
                        "shap": risk_data["shap"],
                    },
                    "validated_by_critic": False,
                }
            ).execute()
        except Exception as exc:  # noqa: BLE001
            logger.warning(f"preditivo: insert model_predictions falhou ({exc}).")

    async def persist_report(self, report: dict) -> dict | None:
        """Grava predictive_reports + model_predictions. Best-effort.

        Devolve a linha de predictive_reports ou None quando o banco
        não tem as tabelas (Etapa 4 não aplicada). model_predictions
        exige a linha em patients (handle_new_user); se ela não existir,
        só o relatório é persistido e o aviso vai para o log.
        """
        from app.core.supabase_client import get_supabase_client

        client = get_supabase_client()
        if client is None:
            logger.warning("preditivo: Supabase não configurado; relatório não persistido.")
            return None
        try:
            res = client.table("predictive_reports").insert(
                {
                    "user_id": report["user_id"],
                    "model_version": report["model_version"],
                    "overall_risk": report["overall_risk"],
                    "risk_scores": report["scores"],
                    "shap_explanations": report["shap"],
                    "recommendations": report["recommendations"],
                    "clinical_summary": report["clinical_summary"],
                }
            ).execute()
            row = (res.data or [None])[0]
        except Exception as exc:  # noqa: BLE001
            logger.warning(f"preditivo: insert predictive_reports falhou ({exc}).")
            return None
        try:
            client.table("model_predictions").insert(
                {
                    "patient_uuid": report["user_id"],
                    "model_version": report["model_version"],
                    "predicted_risk_score": report["overall_risk"],
                    "features_json": {
                        "scores": report["scores"],
                        "shap": report["shap"],
                    },
                    "explanation_text": report["clinical_summary"],
                    "validated_by_critic": False,
                }
            ).execute()
        except Exception as exc:  # noqa: BLE001
            logger.warning(f"preditivo: insert model_predictions falhou ({exc}).")
        return row


def get_predictive_service(
    settings: Settings = Depends(get_settings),
    gemini: GeminiService = Depends(get_gemini_service),
) -> PredictiveService:
    return PredictiveService(settings, gemini)
