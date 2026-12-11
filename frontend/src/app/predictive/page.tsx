import { ScaffoldPlaceholder } from "@/components/scaffold-placeholder";

export default function PredictivePage() {
  return (
    <ScaffoldPlaceholder
      title="Diagnóstico preditivo"
      description="Avaliação de risco por especialidade (XGBoost + Gemini)."
      route="/predictive"
    />
  );
}
