
import { Injectable } from '@angular/core';
import { GoogleGenAI, Type } from "@google/genai";
import { environment } from '../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class GeminiService {
  private ai: GoogleGenAI | null = null;

  constructor() {
    // Etapa 3: a chave vem de environment.geminiApiKey (NG_APP_GEMINI_API_KEY,
    // ver src/environments/ e angular/.env.example). A versão anterior lia
    // process.env.API_KEY, que não existe no browser Angular — o serviço
    // nunca funcionava. ATENÇÃO: a chave vai para o bundle do navegador e
    // fica visível no cliente; o caminho correto é um proxy no backend
    // (Etapa 5). Sem chave, os métodos caem no fallback silencioso.
    const apiKey = environment.geminiApiKey;
    if (!apiKey) {
      console.warn('GeminiService: NG_APP_GEMINI_API_KEY não definida — análises de IA indisponíveis.');
      return;
    }
    this.ai = new GoogleGenAI({ apiKey });
  }

  /**
   * Analyzes a medical document image to extract stress and health biomarkers.
   * Uses Gemini 1.5 Flash for speed and multimodal capabilities.
   */
  async analyzeMedicalDocument(file: File): Promise<string[]> {
    // Etapa 3: sem cliente (chave ausente), retorna fallback silencioso
    // em vez de lançar TypeError em this.ai.models.
    if (!this.ai) return [];

    try {
      const base64Data = await this.fileToBase64(file);
      
      // Remove header from base64 string if present (e.g., "data:image/png;base64,...")
      const cleanBase64 = base64Data.split(',')[1];
      const mimeType = file.type;

      const prompt = `
        Analyze this medical exam image. 
        Identify ONLY abnormal values related to stress, fatigue, or general health (e.g., Cortisol, Vitamin D, Iron, TSH, Glucose, Heart Rate).
        Return a JSON object with a single property 'markers' which is an array of strings strings formatted exactly like "Biomarker: Status" (e.g., "Cortisol: High", "Vit D: Low").
        If the document is not readable or has no relevant data, return an empty array.
      `;

      const response = await this.ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: {
          parts: [
            { inlineData: { mimeType: mimeType, data: cleanBase64 } },
            { text: prompt }
          ]
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              markers: {
                type: Type.ARRAY,
                items: { type: Type.STRING }
              }
            }
          }
        }
      });

      const jsonResponse = JSON.parse(response.text);
      return jsonResponse.markers || [];

    } catch (error) {
      console.error('Gemini Analysis Failed:', error);
      // Fallback/Silent fail to not block the user flow
      return []; 
    }
  }

  /**
   * Performs an intelligent medical triage based on symptom description.
   * Returns the exact translation key for the suggested specialty.
   */
  async triageSymptoms(symptoms: string): Promise<string> {
    // Etapa 3: sem cliente (chave ausente), retorna fallback silencioso
    // em vez de lançar TypeError em this.ai.models.
    if (!this.ai) return 'specGeneral';

    try {
      const prompt = `
        You are an expert AI Medical Triage System. Your goal is to direct the patient to the MOST APPROPRIATE medical specialty based on their complaint to avoid wasting money on the wrong doctor.
        
        Analyze the following symptom description: "${symptoms}"

        Apply these medical routing rules:
        1. **Cardiology (specCardio)**: Heart palpitations, high blood pressure history, chest pain (angina-like), shortness of breath linked to exertion.
        2. **Neurology (specNeuro)**: Migraines, chronic headaches, seizures, numbness, tingling, memory loss, dizziness (vertigo).
        3. **Dermatology (specDerma)**: Rashes, acne, skin spots, hair loss, nail issues, allergies manifesting on skin.
        4. **Orthopedics (specOrtho)**: Joint pain, back pain, muscle strains, bone fractures, arthritis, movement restriction.
        5. **Psychology (specPsych)**: Anxiety, depression, burnout, stress, insomnia (if primary issue), mood swings.
        6. **Nutrition (specNutri)**: Weight loss/gain, dietary planning, food intolerance, gut health (mild).
        7. **General Practice (specGeneral)**: Flu, fever, sore throat, undefined malaise, stomach ache, check-ups, or if symptoms are vague/mixed.
        8. **Pediatrics (specPediat)**: ONLY if the text explicitly mentions a child, baby, or infant.

        OUTPUT: Return a JSON object with a single property 'specialtyKey' containing one of the keys in parentheses above.
      `;

      const response = await this.ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              specialtyKey: { type: Type.STRING, enum: ['specCardio', 'specNeuro', 'specDerma', 'specOrtho', 'specPsych', 'specNutri', 'specGeneral', 'specPediat'] }
            }
          }
        }
      });

      const json = JSON.parse(response.text);
      return json.specialtyKey || 'specGeneral';

    } catch (error) {
      console.error('Triage Analysis Failed:', error);
      return 'specGeneral'; // Fallback to GP
    }
  }

  private fileToBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = error => reject(error);
    });
  }
}
