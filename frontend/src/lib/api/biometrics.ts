/**
 * Clyro Med — biometria via FastAPI (Etapa 5, C1/C3).
 *
 * Endpoints: `POST /biometrics/enroll|verify|liveness` (multipart com
 * a imagem do rosto). As respostas carregam `mock: true` enquanto a
 * Trilha 1 (A2) não ligar a extração real de embedding — as telas
 * devem tratar `mock: true` como "não é prova de identidade" e nunca
 * exibir o resultado como verificação real.
 */
import { apiPostForm } from "./client";

export interface BiometricResult {
  user_id?: string | null;
  embedding_dim?: number | null;
  quality_score?: number | null;
  liveness_verified?: boolean | null;
  liveness_score?: number | null;
  matched_user_id?: string | null;
  similarity?: number | null;
  /** true enquanto o backend responde com o mock da Etapa 3. */
  mock?: boolean;
}

function imageForm(image: File | Blob, extra?: Record<string, string>): FormData {
  const form = new FormData();
  form.append("image", image);
  if (extra) {
    for (const [key, value] of Object.entries(extra)) form.append(key, value);
  }
  return form;
}

/** Cadastra a biometria facial do usuário. */
export function enrollBiometrics(
  userId: string,
  image: File | Blob,
): Promise<BiometricResult> {
  return apiPostForm<BiometricResult>("/biometrics/enroll", imageForm(image, { user_id: userId }));
}

/** Verifica um rosto contra os embeddings cadastrados. */
export function verifyBiometrics(image: File | Blob): Promise<BiometricResult> {
  return apiPostForm<BiometricResult>("/biometrics/verify", imageForm(image));
}

/** Anti-spoofing (liveness) — sem identificar o usuário. */
export function checkLiveness(image: File | Blob): Promise<BiometricResult> {
  return apiPostForm<BiometricResult>("/biometrics/liveness", imageForm(image));
}
