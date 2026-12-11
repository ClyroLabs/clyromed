import { Injectable } from '@angular/core';
import { environment } from '../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class VerificationService {

  constructor() { }

  // ─── Passkeys (WebAuthn) — Etapa 5, B5 ───────────────────────
  // Cliente WebAuthn real: fala com POST /auth/webauthn/* da API
  // FastAPI (JWT da sessão Supabase no header). O desafio expira
  // em 5 min e é de uso único no servidor; a sessão MFA fica
  // registrada em mfa_sessions. Sem navigator.credentials ou sem
  // API configurada, os métodos rejeitam — sem fallback mock.

  private apiUrl = environment.apiUrl;

  private async api(path: string, token: string | null, body: unknown): Promise<any> {
    const res = await fetch(`${this.apiUrl}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.detail || `Falha em ${path} (${res.status}).`);
    return data;
  }

  private static b64urlToBuffer(value: string): ArrayBuffer {
    const b64 = value.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  private static bufferToB64url(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer);
    let bin = '';
    bytes.forEach((b) => (bin += String.fromCharCode(b)));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  /** Registra uma passkey neste aparelho (requer sessão logada). */
  async registerPasskey(token: string, deviceName = 'Aparelho'): Promise<string> {
    if (!window.PublicKeyCredential) throw new Error('Passkeys não suportadas neste navegador.');
    const options = await this.api('/auth/webauthn/register/begin', token, { deviceName });
    const credential = await navigator.credentials.create({
      publicKey: {
        rp: options.rp,
        user: {
          id: VerificationService.b64urlToBuffer(options.user.id),
          name: options.user.name,
          displayName: options.user.displayName,
        },
        challenge: VerificationService.b64urlToBuffer(options.challenge),
        pubKeyCredParams: options.pubKeyCredParams,
        timeout: options.timeout,
        excludeCredentials: (options.excludeCredentials || []).map((c: any) => ({
          id: VerificationService.b64urlToBuffer(c.id),
          type: c.type,
        })),
        authenticatorSelection: options.authenticatorSelection,
        attestation: options.attestation,
      },
    }) as PublicKeyCredential;
    if (!credential) throw new Error('Criação da passkey cancelada.');
    const response = credential.response as AuthenticatorAttestationResponse;
    const result = await this.api('/auth/webauthn/register/complete', token, {
      deviceName,
      response: {
        id: credential.id,
        rawId: VerificationService.bufferToB64url(credential.rawId),
        type: credential.type,
        response: {
          attestationObject: VerificationService.bufferToB64url(response.attestationObject),
          clientDataJSON: VerificationService.bufferToB64url(response.clientDataJSON),
        },
      },
    });
    return result.credential_id as string;
  }

  /** Login por passkey (requer e-mail; devolve o mfa_session_id). */
  async loginWithPasskey(email: string): Promise<{ mfa_session_id: string; verified_until: string }> {
    if (!window.PublicKeyCredential) throw new Error('Passkeys não suportadas neste navegador.');
    const options = await this.api('/auth/webauthn/login/begin', null, { email });
    const credential = await navigator.credentials.get({
      publicKey: {
        challenge: VerificationService.b64urlToBuffer(options.challenge),
        timeout: options.timeout,
        rpId: options.rpId,
        allowCredentials: (options.allowCredentials || []).map((c: any) => ({
          id: VerificationService.b64urlToBuffer(c.id),
          type: c.type,
          transports: c.transports,
        })),
        userVerification: options.userVerification,
      },
    }) as PublicKeyCredential;
    if (!credential) throw new Error('Login por passkey cancelado.');
    const response = credential.response as AuthenticatorAssertionResponse;
    return this.api('/auth/webauthn/login/complete', null, {
      email,
      response: {
        id: credential.id,
        rawId: VerificationService.bufferToB64url(credential.rawId),
        type: credential.type,
        response: {
          authenticatorData: VerificationService.bufferToB64url(response.authenticatorData),
          clientDataJSON: VerificationService.bufferToB64url(response.clientDataJSON),
          signature: VerificationService.bufferToB64url(response.signature),
          userHandle: response.userHandle
            ? VerificationService.bufferToB64url(response.userHandle)
            : null,
        },
      },
    });
  }

  /**
   * LEGADO (mock): simula detecção facial local. NÃO é verificação
   * de identidade — a verificação real é POST /biometrics/* (Etapa 5).
   * In a real app, this would use a library like face-api.js or send the image to an API like AWS Rekognition.
   * Verification Rule: Checks if the image size is reasonable and simulates processing time.
   */
  async detectFace(imageFile: File): Promise<{ detected: boolean, confidence: number }> {
    return new Promise((resolve) => {
      // Simulate network/processing delay
      setTimeout(() => {
        // Mock success for any image for now, unless file name contains "fail"
        const isFailureCase = imageFile.name.toLowerCase().includes('fail');
        
        if (isFailureCase) {
             resolve({ detected: false, confidence: 0.1 });
        } else {
             // Mock high confidence
             resolve({ detected: true, confidence: 0.98 });
        }
      }, 2500);
    });
  }

  /**
   * Validates CPF format and simulates checking against Receita Federal database.
   */
  async verifyCPF(cpf: string): Promise<{ valid: boolean, name?: string }> {
    const cleanCPF = cpf.replace(/[^\d]/g, '');
    
    if (!this.validateCPFAlgo(cleanCPF)) {
        return Promise.resolve({ valid: false });
    }

    return new Promise((resolve) => {
        setTimeout(() => {
            // Mock Database Check
            // We assume any valid CPF algorithm matches a person in this mock
            resolve({ valid: true, name: 'USUÁRIO MOCKADO DA SILVA' });
        }, 1500);
    });
  }

  /**
   * Validates COREN/CRM format and simulates checking against regulatory council.
   */
  async verifyProfessionalId(type: 'CRM' | 'COREN', id: string, uf: string): Promise<{ valid: boolean, details?: any }> {
      // Basic format check (numbers only for this mock)
      const cleanID = id.replace(/[^\d]/g, '');
      
      if (cleanID.length < 4) {
          return Promise.resolve({ valid: false });
      }

      return new Promise((resolve) => {
          setTimeout(() => {
              resolve({ 
                  valid: true, 
                  details: {
                      name: 'DR. MOCK PROFISSIONAL',
                      status: 'ATIVO',
                      type: type,
                      uf: uf
                  }
              });
          }, 2000);
      });
  }

  // Helper: Standard CPF Algorithm
  private validateCPFAlgo(cpf: string): boolean {
    if (cpf.length !== 11 || /^(\d)\1+$/.test(cpf)) return false;
    let sum = 0, remainder;
    
    for (let i = 1; i <= 9; i++) sum = sum + parseInt(cpf.substring(i - 1, i)) * (11 - i);
    remainder = (sum * 10) % 11;
    
    if ((remainder === 10) || (remainder === 11)) remainder = 0;
    if (remainder !== parseInt(cpf.substring(9, 10))) return false;
    
    sum = 0;
    for (let i = 1; i <= 10; i++) sum = sum + parseInt(cpf.substring(i - 1, i)) * (12 - i);
    remainder = (sum * 10) % 11;
    
    if ((remainder === 10) || (remainder === 11)) remainder = 0;
    if (remainder !== parseInt(cpf.substring(10, 11))) return false;
    
    return true;
  }
}
