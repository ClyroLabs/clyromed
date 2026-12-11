// Ajudantes de navegador para biometria do aparelho e certificado A1.
import { startAuthentication, startRegistration } from "@simplewebauthn/browser";

export async function runPasskeyRegistration(getOptions: () => Promise<any>, verify: (response: any) => Promise<any>) {
  const optionsJSON = await getOptions();
  const response = await startRegistration({ optionsJSON });
  return verify(response);
}

export async function runPasskeyLogin(getOptions: () => Promise<any>, verify: (response: any) => Promise<any>) {
  const optionsJSON = await getOptions();
  const response = await startAuthentication({ optionsJSON });
  return verify(response);
}

export function friendlyWebAuthnError(e: any): string {
  if (e?.name === "NotAllowedError") return "Biometria cancelada ou não permitida. Se estiver na pré-visualização, abra o app em uma nova aba.";
  if (e?.name === "InvalidStateError") return "Este aparelho já está cadastrado.";
  if (e?.name === "SecurityError") return "Biometria indisponível neste endereço. Abra o app em uma nova aba.";
  return e?.message ?? "Falha na biometria.";
}

/** Abre o .pfx/.p12 localmente (a senha nunca sai do aparelho) e assina o desafio. */
export async function signWithA1(file: File, password: string, challenge: string) {
  const forge = (await import("node-forge")).default;
  const bytes = new Uint8Array(await file.arrayBuffer());
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  let p12: any;
  try {
    p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(bin), password);
  } catch {
    throw new Error("Senha incorreta ou arquivo de certificado inválido.");
  }
  const oids: any = forge.pki.oids;
  const keyBag = p12.getBags({ bagType: oids.pkcs8ShroudedKeyBag })[oids.pkcs8ShroudedKeyBag]?.[0];
  const certBags = p12.getBags({ bagType: oids.certBag })[oids.certBag] ?? [];
  if (!keyBag?.key || !certBags.length) throw new Error("O arquivo não contém certificado e chave.");
  const key = keyBag.key;
  // Certificado do titular: o que corresponde à chave privada.
  const cert = certBags.map((b: any) => b.cert).find((c: any) => c.publicKey.n?.equals?.(key.n)) ?? certBags[0].cert;
  const md = forge.md.sha256.create();
  md.update(challenge, "utf8");
  return { certPem: forge.pki.certificateToPem(cert), signatureB64: forge.util.encode64(key.sign(md)) };
}

export function deviceLabel() {
  const ua = navigator.userAgent;
  const os = /iPhone|iPad/.test(ua) ? "iPhone/iPad" : /Android/.test(ua) ? "Android" : /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "Aparelho";
  const br = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : /Firefox\//.test(ua) ? "Firefox" : "";
  return `${os}${br ? " · " + br : ""}`;
}
