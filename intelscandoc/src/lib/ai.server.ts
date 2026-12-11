// Server-only Lovable AI Gateway helper (OpenAI Responses, streamed SSE, strict JSON schema).
// Every call runs the guardrail chain from the Cyro Labs guide §8:
// rate limit → prompt-injection block → PII masking → model → Zod schema (self-healing retry)
// → PII restore → output DLP → telemetry row in ai_runs.
import type { ZodType } from "zod";
import { AI_CALLS_PER_MINUTE, DATA_BOUNDARY, MAX_AI_ATTEMPTS, detectPromptInjection, maskPII, redactSecretsDeep, shouldAbstain, unmaskDeep, type PiiVault } from "./guardrails";
const GATEWAY = "https://ai.gateway.lovable.dev/v1/responses";
const MODEL = "openai/gpt-6-astra";

export type ContentPart =
  | { type: "input_text"; text: string }
  | { type: "input_file"; filename: string; file_data: string }
  | { type: "input_image"; image_url: string };

export class AiGatewayError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(bin);
}

export type AiGuard<T> = {
  /** Authenticated (RLS-as-user) client from requireSupabaseAuth; used for rate limit + telemetry. */
  supabase: any;
  operation: string;
  validate: ZodType<T>;
  /** Reads model confidence for the abstention rule; omit when the output has none. */
  confidenceOf?: (r: T) => number | null | undefined;
  /** SHA-256 of the source document, recorded for citation/grounding. */
  sourceHash?: string | null;
};

export type GuardedResult<T> = { data: T; abstained: boolean; correlationId: string; flags: string[] };

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function logRun(guard: AiGuard<any>, row: Record<string, unknown>) {
  try {
    await guard.supabase.from("ai_runs").insert({ operation: guard.operation, model: MODEL, source_hash: guard.sourceHash ?? null, ...row });
  } catch (e) {
    console.error("ai_runs log failed", e);
  }
  console.info(JSON.stringify({ evt: "ai_run", op: guard.operation, model: MODEL, ...row }));
}

export async function aiJson<T>(opts: { name: string; instructions: string; content: ContentPart[]; schema: Record<string, unknown>; guard: AiGuard<T> }): Promise<GuardedResult<T>> {
  const { guard } = opts;
  const correlationId = crypto.randomUUID();
  const started = Date.now();
  const flags: string[] = [];

  // 1. Behavioral rate limit (per authenticated user, enforced in the database)
  const { data: recent } = await guard.supabase.rpc("ai_calls_last_minute");
  if (typeof recent === "number" && recent >= AI_CALLS_PER_MINUTE) {
    await logRun(guard, { correlation_id: correlationId, status: "rate_limited", attempts: 0, latency_ms: 0 });
    throw new AiGatewayError(429, "Muitas análises em sequência. Aguarde um minuto e tente de novo.");
  }

  // 2. Anti prompt-injection on every text part
  for (const part of opts.content) {
    if (part.type !== "input_text") continue;
    const v = detectPromptInjection(part.text);
    if (v.blocked) {
      await logRun(guard, { correlation_id: correlationId, status: "blocked_input", attempts: 0, latency_ms: 0, guard_flags: [v.reason] });
      throw new AiGatewayError(422, "Conteúdo bloqueado pela proteção contra manipulação da IA.");
    }
  }

  // 3. PII masking before the model sees text
  const vault: PiiVault = new Map();
  const content: ContentPart[] = opts.content.map((p) => (p.type === "input_text" ? { ...p, text: maskPII(p.text, vault).text } : p));
  if (vault.size) flags.push(`pii_masked:${vault.size}`);
  const instructions = opts.instructions + DATA_BOUNDARY;

  // 4. Model call + Zod schema enforcement with self-healing (reflexion) loop
  let attempts = 0;
  let lastError = "";
  let parsed: T | null = null;
  try {
    while (attempts < MAX_AI_ATTEMPTS && parsed === null) {
      attempts++;
      const extra: ContentPart[] = lastError
        ? [{ type: "input_text", text: `Sua resposta anterior foi rejeitada pela validação de esquema: ${lastError}. Corrija e responda novamente apenas com o JSON válido.` }]
        : [];
      const raw = await rawJson({ ...opts, instructions, content: [...content, ...extra] });
      const check = guard.validate.safeParse(raw);
      if (check.success) parsed = check.data;
      else lastError = check.error.issues.slice(0, 5).map((i) => `${i.path.join(".") || "(raiz)"}: ${i.message}`).join("; ");
    }
  } catch (e) {
    await logRun(guard, { correlation_id: correlationId, status: "error", attempts, latency_ms: Date.now() - started, guard_flags: flags });
    throw e;
  }
  if (parsed === null) {
    await logRun(guard, { correlation_id: correlationId, status: "schema_failed", attempts, latency_ms: Date.now() - started, guard_flags: [...flags, "schema"] });
    throw new AiGatewayError(422, "A resposta da IA não passou na validação e foi descartada. Encaminhe para análise humana.");
  }
  if (attempts > 1) flags.push(`self_healed:${attempts}`);

  // 5. Restore PII (backend only) and run output DLP
  const restored = unmaskDeep(parsed, vault);
  const dlp = redactSecretsDeep(restored);
  if (dlp.found.length) flags.push(...dlp.found.map((k) => `dlp:${k}`));

  // 6. Abstention rule
  const confidence = guard.confidenceOf ? guard.confidenceOf(dlp.value) : null;
  const abstained = guard.confidenceOf ? shouldAbstain(confidence) : false;

  await logRun(guard, {
    correlation_id: correlationId,
    status: abstained ? "abstained" : dlp.found.length ? "dlp_redacted" : "ok",
    attempts,
    latency_ms: Date.now() - started,
    confidence: confidence ?? null,
    guard_flags: flags,
  });
  return { data: dlp.value, abstained, correlationId, flags };
}

async function rawJson(opts: { name: string; instructions: string; content: ContentPart[]; schema: Record<string, unknown> }): Promise<unknown> {
  const key = process.env["LOVABLE_API_KEY"];
  if (!key) throw new AiGatewayError(401, "Chave de IA não configurada");
  const res = await fetch(GATEWAY, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
      "Lovable-API-Key": key,
      "X-Lovable-AIG-SDK": "fetch",
    },
    body: JSON.stringify({
      model: MODEL,
      instructions: opts.instructions,
      input: [{ role: "user", content: opts.content }],
      stream: true,
      store: false,
      reasoning: { effort: "low" },
      text: { format: { type: "json_schema", name: opts.name, strict: true, schema: opts.schema } },
    }),
  });
  if (!res.ok || !res.body) {
    const body = await res.text().catch(() => "");
    console.error("AI gateway error", res.status, body);
    let msg = "Falha no serviço de IA";
    if (res.status === 402) msg = "Créditos de IA esgotados. Adicione créditos em Configurações → Planos e créditos.";
    else if (res.status === 429) msg = "Muitas requisições à IA. Tente novamente em instantes.";
    else {
      try { msg = JSON.parse(body)?.error?.message ?? JSON.parse(body)?.message ?? msg; } catch { /* keep */ }
    }
    throw new AiGatewayError(res.status, msg);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let text = "";
  let refusal = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      try {
        const ev = JSON.parse(data);
        if (ev.type === "response.output_text.delta") text += ev.delta ?? "";
        else if (ev.type === "response.refusal.delta") refusal += ev.delta ?? "";
        else if (ev.type === "response.failed" || ev.type === "error") {
          throw new AiGatewayError(500, ev.response?.error?.message ?? ev.message ?? "Falha na IA");
        }
      } catch (e) {
        if (e instanceof AiGatewayError) throw e;
      }
    }
  }
  if (!text) throw new AiGatewayError(422, refusal || "A IA não retornou conteúdo para este documento.");
  try {
    return JSON.parse(text);
  } catch {
    return { __invalid_json: text.slice(0, 200) };
  }
}
