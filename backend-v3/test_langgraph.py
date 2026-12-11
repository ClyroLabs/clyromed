import asyncio
import json
from app.agents.clinical_graph.supervisor_node import run_clinical_workflow

async def main():
    print("Iniciando teste do LangGraph Triage Pipeline...")
    print("====================================================")
    
    patient_id = "patient-123"
    session_id = "session-test-001"
    
    try:
        # Chama a função que orquestra o LangGraph
        result = await run_clinical_workflow(patient_id, session_id)
        
        print("\nWORKFLOW CONCLUIDO COM SUCESSO")
        print("====================================================")
        print("Metricas rPPG Simuladas (Trabalhador A):")
        print(json.dumps(result.get("vital_signs", {}), indent=2))
        
        print("\nAnalise Clinica RAG/Drools (Trabalhador B):")
        print(f"Risk Score: {result.get('risk_score')}")
        print(f"Rationale: {result.get('clinical_rationale')}")
        print(f"Interventions: {result.get('recommended_interventions')}")
        
        print("\nValidacao Deterministica OPA (Trabalhador C - Critico):")
        safe_str = "SEGURO" if result.get("is_safe") else "REJEITADO (Inseguro)"
        print(f"Status: {safe_str}")
        print(f"Feedback: {result.get('critic_feedback')}")
        
    except Exception as e:
        print(f"\nERRO NA EXECUCAO: {e}")

if __name__ == "__main__":
    asyncio.run(main())
