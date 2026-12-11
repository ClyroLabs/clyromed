import { useSyncExternalStore } from "react";

export type Lang = "pt" | "en" | "es";
export const LANGS: { code: Lang; label: string; short: string; html: string }[] = [
  { code: "pt", label: "Português (Brasil)", short: "PT", html: "pt-BR" },
  { code: "en", label: "English", short: "EN", html: "en" },
  { code: "es", label: "Español", short: "ES", html: "es" },
];

const pt = {
  "ft.platform": "Plataforma", "ft.access": "Acessar plataforma", "ft.signup": "Criar conta", "ft.validate": "Validar documento",
  "ft.solutions": "Soluções", "ft.security": "Segurança", "ft.sec1": "Identidade gov.br e ICP-Brasil", "ft.sec2": "Biometria do aparelho",
  "ft.sec3": "Trilha de auditoria SHA-256", "ft.sec4": "Dados isolados por organização",
  "ft.for": "Para quem", "ft.for1": "Governo (GOV/B2G)", "ft.for2": "Cartórios e registro de imóveis", "ft.for3": "Empresas (B2B2C)", "ft.for4": "Pessoas físicas e jurídicas",
  "ft.rights": "Todos os direitos reservados",
  "nav.access": "Acessar plataforma",
  "theme.toggle": "Alternar tema claro/escuro",
  "lang.menu": "Idioma",
  "landing.eyebrow": "Processamento inteligente de documentos",
  "landing.title": "Documentos que se leem sozinhos. Processos que andam sozinhos.",
  "landing.lead": "IntelScan Doc lê, extrai e valida dados de qualquer documento, cruza com regras e bases de referência e automatiza o fluxo do processo, entregando à equipe apenas o que exige decisão humana.",
  "landing.start": "Começar agora",
  "landing.validate": "Validar um documento",
  "landing.footer": "IntelScan Doc · Multi-organização · Trilha de auditoria imutável",
  "f1.t": "Leitura inteligente", "f1.d": "Contratos, certidões, matrículas, memoriais e plantas lidos por IA, com pendências apontadas em minutos.",
  "f2.t": "Checklist de conformidade", "f2.d": "Dados extraídos confrontados automaticamente com normas e regras de negócio.",
  "f3.t": "Motor GIS e pareceres", "f3.d": "Análise espacial e pareceres técnicos automatizados quando o documento envolve território.",
  "f4.t": "Fluxo com SLA", "f4.d": "Kanban transparente com prazo regressivo para cada etapa do processo.",
  "f5.t": "Documentos com QR Code", "f5.d": "Documentos com hash SHA-256 e validação pública instantânea.",
  "f6.t": "Integração institucional", "f6.d": "Validação colaborativa por órgãos, cartórios e instituições financeiras.",
  "auth.eyebrow": "Inteligência documental",
  "auth.headline": "Leitura, gestão e automação inteligente de processos e documentos.",
  "auth.slogan": "Cada documento lido. Cada decisão rastreada.",
  "auth.in": "Entrar", "auth.up": "Criar conta",
  "auth.inHint": "Use seu e-mail institucional ou pessoal.",
  "auth.upHint": "Novos usuários entram como Requerente; o administrador atribui outros perfis.",
  "auth.name": "Nome completo", "auth.email": "E-mail", "auth.password": "Senha",
  "auth.stepsTitle": "Acesso protegido em 3 etapas",
  "auth.steps": "E-mail e senha → identidade digital (gov.br ou certificado ICP-Brasil) → digital ou rosto do seu aparelho.",
  "auth.wait": "Aguarde...",
  "auth.toUp": "Não tem conta? Cadastre-se", "auth.toIn": "Já tem conta? Entrar",
  "auth.created": "Conta criada! Confirme seu e-mail para entrar.",
  "auth.badCreds": "E-mail ou senha incorretos",
  "val.back": "Página inicial", "val.title": "Validação pública", "val.ok": "Documento autêntico", "val.notFound": "Código não encontrado",
  "val.doc": "Documento", "val.code": "Código", "val.process": "Processo", "val.object": "Objeto", "val.address": "Endereço",
  "val.issuer": "Emissor", "val.issued": "Emitido em", "val.annot": "Averbação", "val.notAnnot": "Não averbado",
  "val.placeholder": "Ex.: ALV-2026-1A2B3C4D", "val.submit": "Validar",
};
type Dict = typeof pt;

const en: Dict = {
  "ft.platform": "Platform", "ft.access": "Open platform", "ft.signup": "Create account", "ft.validate": "Validate document",
  "ft.solutions": "Solutions", "ft.security": "Security", "ft.sec1": "gov.br and ICP-Brasil identity", "ft.sec2": "Device biometrics",
  "ft.sec3": "SHA-256 audit trail", "ft.sec4": "Data isolated per organization",
  "ft.for": "Who it's for", "ft.for1": "Government (GOV/B2G)", "ft.for2": "Registries and land records", "ft.for3": "Businesses (B2B2C)", "ft.for4": "Individuals and companies",
  "ft.rights": "All rights reserved",
  "nav.access": "Open platform",
  "theme.toggle": "Toggle light/dark theme",
  "lang.menu": "Language",
  "landing.eyebrow": "Intelligent document processing",
  "landing.title": "Documents that read themselves. Processes that move on their own.",
  "landing.lead": "IntelScan Doc reads, extracts and validates data from any document, checks it against rules and reference sources, and automates the process flow — handing your team only what needs a human decision.",
  "landing.start": "Get started",
  "landing.validate": "Validate a document",
  "landing.footer": "IntelScan Doc · Multi-organization · Immutable audit trail",
  "f1.t": "Intelligent reading", "f1.d": "Contracts, certificates, deeds, reports and plans read by AI, with issues flagged in minutes.",
  "f2.t": "Compliance checklist", "f2.d": "Extracted data automatically checked against standards and business rules.",
  "f3.t": "GIS engine and reports", "f3.d": "Spatial analysis and automated technical opinions when a document involves land.",
  "f4.t": "SLA-driven flow", "f4.d": "Transparent kanban with countdown deadlines for every process stage.",
  "f5.t": "QR Code documents", "f5.d": "Documents with SHA-256 hash and instant public validation.",
  "f6.t": "Institutional integration", "f6.d": "Collaborative validation by agencies, registries and financial institutions.",
  "auth.eyebrow": "Document intelligence",
  "auth.headline": "Intelligent reading, management and automation of processes and documents.",
  "auth.slogan": "Every document read. Every decision traced.",
  "auth.in": "Sign in", "auth.up": "Create account",
  "auth.inHint": "Use your work or personal email.",
  "auth.upHint": "New users start as Applicant; an administrator assigns other roles.",
  "auth.name": "Full name", "auth.email": "Email", "auth.password": "Password",
  "auth.stepsTitle": "3-step protected access",
  "auth.steps": "Email and password → digital identity (gov.br or ICP-Brasil certificate) → your device's fingerprint or face.",
  "auth.wait": "Please wait...",
  "auth.toUp": "No account? Sign up", "auth.toIn": "Already have an account? Sign in",
  "auth.created": "Account created! Confirm your email to sign in.",
  "auth.badCreds": "Incorrect email or password",
  "val.back": "Home", "val.title": "Public validation", "val.ok": "Authentic document", "val.notFound": "Code not found",
  "val.doc": "Document", "val.code": "Code", "val.process": "Process", "val.object": "Subject", "val.address": "Address",
  "val.issuer": "Issuer", "val.issued": "Issued on", "val.annot": "Registry annotation", "val.notAnnot": "Not annotated",
  "val.placeholder": "e.g. ALV-2026-1A2B3C4D", "val.submit": "Validate",
};

const es: Dict = {
  "ft.platform": "Plataforma", "ft.access": "Acceder a la plataforma", "ft.signup": "Crear cuenta", "ft.validate": "Validar documento",
  "ft.solutions": "Soluciones", "ft.security": "Seguridad", "ft.sec1": "Identidad gov.br e ICP-Brasil", "ft.sec2": "Biometría del dispositivo",
  "ft.sec3": "Registro de auditoría SHA-256", "ft.sec4": "Datos aislados por organización",
  "ft.for": "Para quién", "ft.for1": "Gobierno (GOV/B2G)", "ft.for2": "Notarías y registro de la propiedad", "ft.for3": "Empresas (B2B2C)", "ft.for4": "Personas físicas y jurídicas",
  "ft.rights": "Todos los derechos reservados",
  "nav.access": "Acceder a la plataforma",
  "theme.toggle": "Cambiar tema claro/oscuro",
  "lang.menu": "Idioma",
  "landing.eyebrow": "Procesamiento inteligente de documentos",
  "landing.title": "Documentos que se leen solos. Procesos que avanzan solos.",
  "landing.lead": "IntelScan Doc lee, extrae y valida datos de cualquier documento, los cruza con reglas y bases de referencia y automatiza el flujo del proceso, entregando al equipo solo lo que requiere decisión humana.",
  "landing.start": "Comenzar ahora",
  "landing.validate": "Validar un documento",
  "landing.footer": "IntelScan Doc · Multiorganización · Registro de auditoría inmutable",
  "f1.t": "Lectura inteligente", "f1.d": "Contratos, certificados, escrituras, memorias y planos leídos por IA, con pendientes señalados en minutos.",
  "f2.t": "Checklist de cumplimiento", "f2.d": "Datos extraídos contrastados automáticamente con normas y reglas de negocio.",
  "f3.t": "Motor GIS y dictámenes", "f3.d": "Análisis espacial y dictámenes técnicos automatizados cuando el documento involucra territorio.",
  "f4.t": "Flujo con SLA", "f4.d": "Kanban transparente con plazo regresivo para cada etapa del proceso.",
  "f5.t": "Documentos con código QR", "f5.d": "Documentos con hash SHA-256 y validación pública instantánea.",
  "f6.t": "Integración institucional", "f6.d": "Validación colaborativa por organismos, notarías e instituciones financieras.",
  "auth.eyebrow": "Inteligencia documental",
  "auth.headline": "Lectura, gestión y automatización inteligente de procesos y documentos.",
  "auth.slogan": "Cada documento leído. Cada decisión rastreada.",
  "auth.in": "Iniciar sesión", "auth.up": "Crear cuenta",
  "auth.inHint": "Usa tu correo institucional o personal.",
  "auth.upHint": "Los nuevos usuarios entran como Solicitante; el administrador asigna otros perfiles.",
  "auth.name": "Nombre completo", "auth.email": "Correo electrónico", "auth.password": "Contraseña",
  "auth.stepsTitle": "Acceso protegido en 3 pasos",
  "auth.steps": "Correo y contraseña → identidad digital (gov.br o certificado ICP-Brasil) → huella o rostro de tu dispositivo.",
  "auth.wait": "Espera...",
  "auth.toUp": "¿No tienes cuenta? Regístrate", "auth.toIn": "¿Ya tienes cuenta? Inicia sesión",
  "auth.created": "¡Cuenta creada! Confirma tu correo para entrar.",
  "auth.badCreds": "Correo o contraseña incorrectos",
  "val.back": "Página de inicio", "val.title": "Validación pública", "val.ok": "Documento auténtico", "val.notFound": "Código no encontrado",
  "val.doc": "Documento", "val.code": "Código", "val.process": "Proceso", "val.object": "Objeto", "val.address": "Dirección",
  "val.issuer": "Emisor", "val.issued": "Emitido el", "val.annot": "Anotación registral", "val.notAnnot": "No anotado",
  "val.placeholder": "Ej.: ALV-2026-1A2B3C4D", "val.submit": "Validar",
};

const DICTS: Record<Lang, Dict> = { pt, en, es };
export type TKey = keyof Dict;

const KEY = "intelscan.lang";
const listeners = new Set<() => void>();
function read(): Lang {
  const v = typeof window !== "undefined" ? window.localStorage.getItem(KEY) : null;
  return v === "en" || v === "es" ? v : "pt";
}
export function setLang(l: Lang) {
  window.localStorage.setItem(KEY, l);
  document.documentElement.lang = LANGS.find((x) => x.code === l)!.html;
  listeners.forEach((f) => f());
}
function subscribe(f: () => void) {
  listeners.add(f);
  return () => listeners.delete(f);
}

export function useLang(): Lang {
  return useSyncExternalStore(subscribe, read, () => "pt");
}
export function useT() {
  const lang = useLang();
  return { lang, t: (k: TKey) => DICTS[lang][k], locale: LANGS.find((x) => x.code === lang)!.html };
}
