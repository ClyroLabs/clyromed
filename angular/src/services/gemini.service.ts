import { Injectable, inject } from '@angular/core';
import { ApiClientService } from './api-client.service';

/**
 * Clyro Med — análises de IA via proxy do backend (Etapa 5, C4).
 *
 * REESCRITO na Etapa 5: nenhuma chamada ao Gemini parte mais do
 * navegador. As análises vão para o proxy autenticado do FastAPI
 * (`POST /ai/analyze-document` e `POST /ai/triage`, contrato da
 * Trilha 1, A7), com o JWT da sessão anexado pelo `ApiClientService`.
 * A chave do Gemini vive só no servidor — `NG_APP_GEMINI_API_KEY` foi
 * removida de `src/environments/` e de `angular/.env.example`, e a
 * dependência `@google/genai` foi removida do `package.json`.
 *
 * Contrato público preservado para não quebrar os componentes
 * (`neural-calibration` e `telemedicine`): em falha do proxy, os
 * métodos devolvem o mesmo fallback de antes (`[]` / `'specGeneral'`)
 * e registram o erro com o status — sem voltar a chamar o Gemini
 * direto e sem fingir que a análise aconteceu.
 */
@Injectable({
  providedIn: 'root'
})
export class GeminiService {
  private api = inject(ApiClientService);

  /**
   * Analyzes a medical document image to extract stress and health biomarkers.
   * Via backend proxy; returns the `markers` array ("Biomarker: Status").
   */
  async analyzeMedicalDocument(file: File): Promise<string[]> {
    try {
      const form = new FormData();
      form.append('file', file);
      const data = await this.api.postForm<{ markers?: string[] }>(
        '/ai/analyze-document',
        form,
      );
      return data.markers ?? [];
    } catch (error) {
      console.error('Gemini Analysis Failed (via proxy /ai/analyze-document):', error);
      return [];
    }
  }

  /**
   * Performs an intelligent medical triage based on symptom description.
   * Returns the exact translation key for the suggested specialty.
   */
  async triageSymptoms(symptoms: string): Promise<string> {
    try {
      const data = await this.api.post<{ specialtyKey?: string; specialty_key?: string }>(
        '/ai/triage',
        { symptoms },
      );
      // O serviço do backend devolve `specialty_key` (snake_case); aceita
      // também `specialtyKey` caso a rota normalize para camelCase.
      return data.specialtyKey ?? data.specialty_key ?? 'specGeneral';
    } catch (error) {
      console.error('Triage Analysis Failed (via proxy /ai/triage):', error);
      return 'specGeneral'; // Fallback to GP
    }
  }
}
