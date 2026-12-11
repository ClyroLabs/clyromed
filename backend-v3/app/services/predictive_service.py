import logging
import json
from typing import Dict, Any

from fastapi import Depends
from app.core.config import Settings, get_settings
from app.services.gemini_service import GeminiService, get_gemini_service

logger = logging.getLogger(__name__)

class PredictiveService:
    def __init__(self, settings: Settings, gemini: GeminiService):
        self.settings = settings
        self.gemini = gemini
        self.model_version = "xgboost-v1.2.0"
        self.specialties = ["cardiology", "neurology", "psychology", "general"]
        # TODO: Load actual XGBoost model and SHAP Explainer
        # self.model = xgb.Booster()
        # self.model.load_model("models/clyro_risk_xgb.json")
        # self.explainer = shap.TreeExplainer(self.model)

    async def extract_features(self, symptoms: str, biomarkers: list[dict], checkin_data: dict) -> list[float]:
        """
        Converts text and raw medical data into a normalized feature vector for XGBoost.
        """
        # In a real implementation, NLP (e.g. ClinicalBERT) would be used to extract symptom vectors
        # and numerical scaling applied to biomarkers.
        import numpy as np
        return np.random.rand(12).tolist()  # 12 features simulated

    async def predict_risk(self, feature_vector: list[float]) -> dict:
        """
        Runs XGBoost inference and SHAP explainability.
        """
        import numpy as np
        
        # Real code:
        # dmatrix = xgb.DMatrix(np.array([feature_vector]))
        # scores = self.model.predict(dmatrix)
        # shap_values = self.explainer.shap_values(np.array([feature_vector]))

        scores = {}
        shap_explanations = {}

        feature_names = [
            "age", "bmi", "systolic_bp", "heart_rate", "stress_level",
            "sleep_quality", "blood_sugar", "cholesterol", "symptom_severity",
            "pain_index", "mood_score", "energy_level"
        ]

        for s in self.specialties:
            score = float(np.random.uniform(5, 85))
            scores[s] = score
            
            # Generate fake SHAP values for top 2 factors
            indices = np.random.choice(len(feature_names), 2, replace=False)
            factors = []
            for idx in indices:
                impact = float(np.random.uniform(-1.5, 1.5))
                factors.append({
                    "name": feature_names[idx],
                    "impact": impact,
                    "direction": "positive" if impact > 0 else "negative"
                })
            shap_explanations[s] = sorted(factors, key=lambda x: abs(x["impact"]), reverse=True)

        overall = float(np.mean(list(scores.values())))
        return {
            "scores": scores,
            "overall_risk": overall,
            "shap": shap_explanations
        }

    async def generate_clinical_report(self, user_id: str, symptoms: str, risk_data: dict) -> dict:
        """
        Pipeline: Features -> XGBoost -> SHAP -> Gemini -> Final Report
        """
        logger.info(f"Generating predictive report for user {user_id}")
        
        # 1. Gemini Clinical Interpretation (Etapa 4, M3: com guardrails;
        # o terceiro retorno traz as flags e a abstenção da cadeia).
        prompt_data = {
            "symptoms": symptoms,
            "risk_scores": risk_data["scores"],
            "shap_factors": risk_data["shap"],
            "overall_risk": risk_data["overall_risk"]
        }

        clinical_summary, recommendations, guard_info = await self.gemini.interpret_risk(
            prompt_data, user_id=user_id
        )

        report = {
            "user_id": user_id,
            "model_version": f"{self.model_version}+shap+gemini_1.5_pro",
            "overall_risk": risk_data["overall_risk"],
            "scores": risk_data["scores"],
            "shap": risk_data["shap"],
            "clinical_summary": clinical_summary,
            "recommendations": recommendations,
            "guard_flags": guard_info.get("flags", []),
            "abstained": guard_info.get("abstained", False),
            "guard_correlation_id": guard_info.get("correlation_id"),
        }
        return report

def get_predictive_service(
    settings: Settings = Depends(get_settings),
    gemini: GeminiService = Depends(get_gemini_service)
) -> PredictiveService:
    return PredictiveService(settings, gemini)
