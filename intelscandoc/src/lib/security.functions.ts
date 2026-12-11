import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  allowedIdentityMethods,
  canRegisterPasskey,
  isValidCpf,
  livenessDecision,
  MFA_SESSION_HOURS,
  parseIcpCommonName,
} from "./security-rules";
import type { AppRole } from "./session";

type Ctx = { supabase: any; userId: string; claims: any };

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

function rp() {
  const origin = getRequestHeader("origin") ?? "";
  if (!origin) throw new Error("Origem da requisição ausente");
  return { origin, rpID: new URL(origin).hostname };
}

async function loadUser(ctx: Ctx) {
  const db = await admin();
  const [{ data: profile }, { data: roles }] = await Promise.all([
    db.from("profiles").select("tenant_id,full_name,email").eq("id", ctx.userId).single(),
    db.from("user_roles").select("role").eq("user_id", ctx.userId),
  ]);
  return { db, profile, roles: (roles ?? []).map((r: any) => r.role as AppRole) };
}

async function logEvent(db: any, userId: string, tenantId: string | null, event_type: string, payload: Record<string, unknown> = {}) {
  await db.from("security_events").insert({
    user_id: userId,
    tenant_id: tenantId,
    event_type,
    payload,
    ip: getRequestHeader("cf-connecting-ip") ?? getRequestHeader("x-forwarded-for") ?? null,
    user_agent: getRequestHeader("user-agent") ?? null,
  });
}

async function lockedCpf(db: any, userId: string): Promise<string | null> {
  const { data } = await db.from("identity_verifications").select("cpf").eq("user_id", userId).eq("status", "aprovado").order("created_at").limit(1);
  return data?.[0]?.cpf ?? null;
}

async function saveIdentity(ctx: Ctx, row: Record<string, unknown> & { cpf: string; method: string }) {
  const { db, profile, roles } = await loadUser(ctx);
  const allowed = allowedIdentityMethods(roles);
  const kind = row.method === "govbr" ? "govbr" : "icp";
  if (!allowed.includes(kind)) throw new Error("Seu perfil exige certificado digital ICP-Brasil.");
  const locked = await lockedCpf(db, ctx.userId);
  if (locked && locked !== row.cpf) {
    await logEvent(db, ctx.userId, profile.tenant_id, "identidade_cpf_divergente", { method: row.method });
    throw new Error("O CPF não confere com o já vinculado à sua conta.");
  }
  const { data: other } = await db.from("identity_verifications").select("user_id").eq("cpf", row.cpf).eq("status", "aprovado").neq("user_id", ctx.userId).limit(1);
  if (other?.length) throw new Error("Este CPF já está vinculado a outra conta.");
  const { error } = await db.from("identity_verifications").insert({ ...row, user_id: ctx.userId, tenant_id: profile.tenant_id, status: "aprovado" });
  if (error) throw new Error("Não foi possível salvar a verificação.");
  await logEvent(db, ctx.userId, profile.tenant_id, "identidade_verificada", { method: row.method, cpf_final: row.cpf.slice(-2) });
  return { ok: true };
}

// ---------- gov.br (simulado) ----------
export const verifyGovBr = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { profile } = await loadUser(context as Ctx);
    const { autenticarGovBr } = await import("./integrations-mock");
    const r = await autenticarGovBr(profile.email ?? "", profile.full_name ?? "");
    return saveIdentity(context as Ctx, { method: "govbr", cpf: r.cpf, full_name: r.nome, level: r.nivel });
  });

// ---------- Certificado ICP-Brasil ----------
async function newChallenge(db: any, userId: string, kind: string, challenge?: string) {
  const value = challenge ?? Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
  await db.from("webauthn_challenges").upsert({ user_id: userId, challenge: value, kind, created_at: new Date().toISOString() });
  return value;
}
async function takeChallenge(db: any, userId: string, kind: string) {
  const { data } = await db.from("webauthn_challenges").select("*").eq("user_id", userId).maybeSingle();
  await db.from("webauthn_challenges").delete().eq("user_id", userId);
  if (!data || data.kind !== kind || Date.now() - new Date(data.created_at).getTime() > 5 * 60_000) throw new Error("Desafio expirado. Tente novamente.");
  return data.challenge as string;
}

export const icpChallenge = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin();
    return { challenge: await newChallenge(db, (context as Ctx).userId, "icp") };
  });

export const verifyIcpCertificate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ certPem: z.string().min(100).max(20000), signatureB64: z.string().min(10).max(4000) }).parse(d))
  .handler(async ({ data, context }) => {
    const ctx = context as Ctx;
    const db = await admin();
    const challenge = await takeChallenge(db, ctx.userId, "icp");
    const forge = (await import("node-forge")).default;
    let cert: any;
    try {
      cert = forge.pki.certificateFromPem(data.certPem);
    } catch {
      throw new Error("Certificado inválido.");
    }
    const now = new Date();
    if (now < cert.validity.notBefore || now > cert.validity.notAfter) throw new Error("Certificado fora do prazo de validade.");
    const issuer = cert.issuer.attributes.map((a: any) => `${a.shortName ?? a.name}=${a.value}`).join(", ");
    if (!/ICP-Brasil/i.test(issuer)) throw new Error("O certificado não foi emitido por uma Autoridade Certificadora ICP-Brasil.");
    // Prova de posse da chave privada: assinatura do desafio.
    const md = forge.md.sha256.create();
    md.update(challenge, "utf8");
    let ok = false;
    try {
      ok = cert.publicKey.verify(md.digest().bytes(), forge.util.decode64(data.signatureB64));
    } catch {
      ok = false;
    }
    if (!ok) throw new Error("Assinatura do certificado não confere.");
    const cn = cert.subject.getField("CN")?.value ?? "";
    const { name, cpf } = parseIcpCommonName(cn);
    if (!cpf || (cpf.length === 11 && !isValidCpf(cpf))) throw new Error("Não foi possível ler um CPF/CNPJ válido do certificado.");
    const fp = forge.md.sha256.create().update(forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes()).digest().toHex();
    return saveIdentity(ctx, {
      method: "icp_a1",
      cpf,
      full_name: name,
      level: "certificado",
      cert_subject: cn,
      cert_issuer: issuer,
      cert_serial: cert.serialNumber,
      cert_fingerprint: fp,
      cert_valid_from: cert.validity.notBefore.toISOString(),
      cert_valid_to: cert.validity.notAfter.toISOString(),
    });
  });

// Token A3 (simulado no MVP: leitura via middleware do token não disponível no navegador).
export const verifyIcpA3Mock = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ cpf: z.string(), name: z.string().min(3).max(120) }).parse(d))
  .handler(async ({ data, context }) => {
    const cpf = data.cpf.replace(/\D/g, "");
    if (!isValidCpf(cpf)) throw new Error("CPF inválido.");
    const until = new Date(Date.now() + 365 * 86400_000).toISOString();
    return saveIdentity(context as Ctx, {
      method: "icp_a3",
      cpf,
      full_name: data.name,
      level: "certificado",
      cert_subject: `${data.name.toUpperCase()}:${cpf}`,
      cert_issuer: "AC Simulada ICP-Brasil (token A3)",
      cert_valid_to: until,
    });
  });

// ---------- Prova de vida ----------
export const submitLiveness = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ selfiePath: z.string(), documentPath: z.string() }).parse(d))
  .handler(async ({ data, context }) => {
    const ctx = context as Ctx;
    for (const p of [data.selfiePath, data.documentPath]) if (!p.startsWith(`${ctx.userId}/`) || p.includes("..")) throw new Error("Arquivo inválido.");
    const { db, profile } = await loadUser(ctx);
    const [s, d] = await Promise.all([db.storage.from("identity").download(data.selfiePath), db.storage.from("identity").download(data.documentPath)]);
    if (s.error || d.error) throw new Error("Arquivos não encontrados.");
    const { compararFaces } = await import("./integrations-mock");
    const { score } = await compararFaces(s.data.size, d.data.size);
    const status = livenessDecision(score);
    await db.from("liveness_checks").insert({ user_id: ctx.userId, tenant_id: profile.tenant_id, selfie_path: data.selfiePath, document_path: data.documentPath, score, status });
    await logEvent(db, ctx.userId, profile.tenant_id, "prova_de_vida", { score, status });
    return { score, status };
  });

// ---------- Biometria do aparelho (WebAuthn) ----------
const b64 = {
  enc: (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""),
  dec: (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0)),
};

async function sessionOk(db: any, ctx: Ctx) {
  const sid = ctx.claims?.session_id;
  if (!sid) return false;
  const { data } = await db.from("mfa_sessions").select("verified_until").eq("session_id", sid).eq("user_id", ctx.userId).maybeSingle();
  return !!data && new Date(data.verified_until) > new Date();
}

async function markSession(db: any, ctx: Ctx) {
  const sid = ctx.claims?.session_id;
  if (!sid) throw new Error("Sessão inválida.");
  await db.from("mfa_sessions").upsert({ session_id: sid, user_id: ctx.userId, verified_until: new Date(Date.now() + MFA_SESSION_HOURS * 3600_000).toISOString() });
}

export const passkeyRegisterOptions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const ctx = context as Ctx;
    const { db, profile } = await loadUser(ctx);
    const [{ data: creds }, { data: idv }, { data: lv }] = await Promise.all([
      db.from("webauthn_credentials").select("credential_id,transports").eq("user_id", ctx.userId).is("revoked_at", null),
      db.from("identity_verifications").select("created_at").eq("user_id", ctx.userId).eq("status", "aprovado").order("created_at", { ascending: false }).limit(1),
      db.from("liveness_checks").select("created_at,status").eq("user_id", ctx.userId).order("created_at", { ascending: false }).limit(1),
    ]);
    if (!idv?.length || lv?.[0]?.status !== "aprovado") throw new Error("Conclua a identidade digital e a prova de vida antes.");
    const allowed = canRegisterPasskey({
      passkeys: creds?.length ?? 0,
      sessionOk: await sessionOk(db, ctx),
      identityAt: idv?.[0] ? new Date(idv[0].created_at) : null,
      livenessApprovedAt: lv?.[0]?.status === "aprovado" ? new Date(lv[0].created_at) : null,
    });
    if (!allowed) throw new Error("Para cadastrar outro aparelho, refaça a identidade digital e a selfie (recuperação de acesso).");
    const { generateRegistrationOptions } = await import("@simplewebauthn/server");
    const { rpID } = rp();
    const options = await generateRegistrationOptions({
      rpName: "IntelScan Doc",
      rpID,
      userName: profile.email ?? ctx.userId,
      userDisplayName: profile.full_name ?? undefined,
      userID: new TextEncoder().encode(ctx.userId),
      attestationType: "none",
      excludeCredentials: (creds ?? []).map((c: any) => ({ id: c.credential_id, transports: c.transports })),
      authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
    });
    await newChallenge(db, ctx.userId, "register", options.challenge);
    return JSON.parse(JSON.stringify(options));
  });

export const passkeyRegisterVerify = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ response: z.any(), deviceName: z.string().max(60) }).parse(d))
  .handler(async ({ data, context }) => {
    const ctx = context as Ctx;
    const { db, profile } = await loadUser(ctx);
    const expectedChallenge = await takeChallenge(db, ctx.userId, "register");
    const { verifyRegistrationResponse } = await import("@simplewebauthn/server");
    const { origin, rpID } = rp();
    const v = await verifyRegistrationResponse({ response: data.response, expectedChallenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true });
    if (!v.verified || !v.registrationInfo) throw new Error("Biometria não confirmada.");
    const c = v.registrationInfo.credential;
    await db.from("webauthn_credentials").insert({
      user_id: ctx.userId,
      tenant_id: profile.tenant_id,
      credential_id: c.id,
      public_key: b64.enc(c.publicKey),
      counter: c.counter,
      transports: c.transports ?? [],
      device_name: data.deviceName || "Aparelho",
    });
    await markSession(db, ctx);
    await logEvent(db, ctx.userId, profile.tenant_id, "biometria_cadastrada", { device: data.deviceName });
    return { ok: true };
  });

export const passkeyLoginOptions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const ctx = context as Ctx;
    const db = await admin();
    const { data: creds } = await db.from("webauthn_credentials").select("credential_id,transports").eq("user_id", ctx.userId).is("revoked_at", null);
    if (!creds?.length) throw new Error("Nenhum aparelho cadastrado.");
    const { generateAuthenticationOptions } = await import("@simplewebauthn/server");
    const options = await generateAuthenticationOptions({
      rpID: rp().rpID,
      userVerification: "required",
      allowCredentials: creds.map((c: any) => ({ id: c.credential_id, transports: c.transports })),
    });
    await newChallenge(db, ctx.userId, "login", options.challenge);
    return JSON.parse(JSON.stringify(options));
  });

export const passkeyLoginVerify = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ response: z.any() }).parse(d))
  .handler(async ({ data, context }) => {
    const ctx = context as Ctx;
    const { db, profile } = await loadUser(ctx);
    const expectedChallenge = await takeChallenge(db, ctx.userId, "login");
    const { data: cred } = await db.from("webauthn_credentials").select("*").eq("user_id", ctx.userId).eq("credential_id", data.response?.id).is("revoked_at", null).maybeSingle();
    if (!cred) {
      await logEvent(db, ctx.userId, profile.tenant_id, "biometria_falhou", { motivo: "aparelho_desconhecido" });
      throw new Error("Aparelho não reconhecido.");
    }
    const { verifyAuthenticationResponse } = await import("@simplewebauthn/server");
    const { origin, rpID } = rp();
    let v;
    try {
      v = await verifyAuthenticationResponse({
        response: data.response,
        expectedChallenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        requireUserVerification: true,
        credential: { id: cred.credential_id, publicKey: b64.dec(cred.public_key), counter: Number(cred.counter), transports: cred.transports },
      });
    } catch {
      v = { verified: false } as any;
    }
    if (!v.verified) {
      await logEvent(db, ctx.userId, profile.tenant_id, "biometria_falhou", { device: cred.device_name });
      throw new Error("Biometria não confirmada.");
    }
    await db.from("webauthn_credentials").update({ counter: v.authenticationInfo.newCounter, last_used_at: new Date().toISOString() }).eq("id", cred.id);
    await markSession(db, ctx);
    await logEvent(db, ctx.userId, profile.tenant_id, "login_biometrico", { device: cred.device_name });
    return { ok: true };
  });

export const revokePasskey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const ctx = context as Ctx;
    const { db, profile, roles } = await loadUser(ctx);
    const { data: cred } = await db.from("webauthn_credentials").select("user_id,tenant_id").eq("id", data.id).maybeSingle();
    if (!cred) throw new Error("Aparelho não encontrado.");
    const isAdmin = roles.includes("admin") && cred.tenant_id === profile.tenant_id;
    if (cred.user_id !== ctx.userId && !isAdmin) throw new Error("Sem permissão.");
    if (cred.user_id === ctx.userId && !(await sessionOk(db, ctx))) throw new Error("Confirme sua biometria antes.");
    await db.from("webauthn_credentials").update({ revoked_at: new Date().toISOString() }).eq("id", data.id);
    await logEvent(db, cred.user_id, cred.tenant_id, "aparelho_revogado", { por: ctx.userId });
    return { ok: true };
  });

// ---------- Revisão (administrador) ----------
export const reviewLiveness = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid(), decision: z.enum(["aprovado", "reprovado"]), note: z.string().max(500).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const ctx = context as Ctx;
    const { data: isAdmin } = await ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: "admin" });
    if (!isAdmin) throw new Error("Apenas administradores.");
    const { db, profile } = await loadUser(ctx);
    const { data: lv } = await db.from("liveness_checks").select("user_id,tenant_id").eq("id", data.id).maybeSingle();
    if (!lv || lv.tenant_id !== profile.tenant_id) throw new Error("Registro não encontrado.");
    await db.from("liveness_checks").update({ status: data.decision, reviewed_by: ctx.userId, reviewed_at: new Date().toISOString(), review_note: data.note ?? null }).eq("id", data.id);
    await logEvent(db, lv.user_id, lv.tenant_id, "prova_de_vida_revisada", { decisao: data.decision, por: ctx.userId });
    return { ok: true };
  });
