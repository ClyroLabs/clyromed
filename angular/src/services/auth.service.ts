import { Injectable, signal } from '@angular/core';
import { Observable, from, of, timer } from 'rxjs';
import { map, tap, switchMap } from 'rxjs/operators';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { environment } from '../environments/environment';
import { AUTH_CONFIG } from '../config/auth.config';
import { UserProfile, PlanType } from '../models/saas.types';

export type AuthProvider = 'google' | 'facebook' | 'email';

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private supabase: SupabaseClient;

  // Central User State
  currentUser = signal<UserProfile | null>(null);

  constructor() {
    this.supabase = createClient(environment.supabaseUrl, environment.supabaseKey);
  }

  /**
   * Register a new user via Supabase
   */
  signUp(payload: any): Observable<any> {
    const { email, password, firstName, lastName, role, crm, specialty } = payload;

    // 1. Sign up with Supabase Auth
    // Metadados em snake_case, no mesmo padrão do frontend Next.js
    // (frontend/src/lib/supabase/auth.ts): o trigger handle_new_user da
    // Etapa 4 e o fallback ensureUserProfile leem first_name/last_name.
    return from(this.supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          first_name: firstName,
          last_name: lastName,
          role: role === 'doctor' ? 'DOCTOR' : 'PATIENT',
          crm: crm || null,
          specialty: specialty || null
        }
      }
    })).pipe(
      switchMap(async (authResponse) => {
        if (authResponse.error) throw authResponse.error;
        if (!authResponse.data.user) throw new Error('No user created');

        const userId = authResponse.data.user.id;

        // 2. Insert na tabela pública 'users' (schema.sql).
        // Colunas snake_case reais de users: id, email, first_name,
        // last_name, role, plan_id, crm, specialty, avatar_url,
        // biometric_verified. A senha NUNCA vai para esta tabela: a
        // autenticação é responsabilidade exclusiva do Supabase Auth.
        // A foto capturada (data URL base64) não é persistida em
        // avatar_url — o upload vai pelo bucket `avatars` via
        // uploadAvatar() (POST /storage/avatar, Etapa 5, B2).
        // biometric_verified começa false: a verificação real é o
        // liveness do cadastro (register.component.ts chama
        // POST /biometrics/liveness e depois POST /biometrics/enroll;
        // só o enroll marca biometric_verified=true).
        const { error: dbError } = await this.supabase
          .from('users')
          .insert({
            id: userId,
            email,
            first_name: firstName,
            last_name: lastName,
            role: role === 'doctor' ? 'DOCTOR' : 'PATIENT',
            plan_id: 'free',
            crm: crm || null,
            specialty: specialty || null,
            avatar_url: null,
            biometric_verified: false
          });

        if (dbError) {
          // Rollback auth user if DB fails? 
          // For now, just throw
          console.error('DB Insert Error:', dbError);
          throw new Error(dbError.message);
        }

        return { success: true, user: { ...payload, id: userId } };
      }),
      tap(response => {
        if (response.success) {
          this.mockUserLogin(response.user, 'free');
        }
      })
    );
  }

  /**
   * Etapa 5 (B2) — upload do avatar para o bucket `avatars` via API
   * FastAPI (POST /storage/avatar). O caminho é persistido em
   * users.avatar_url pelo backend (upsert: substitui o anterior).
   * A foto capturada no cadastro NÃO vai mais como base64 para o
   * perfil — o avatar só existe via este upload.
   */
  async uploadAvatar(file: File): Promise<string> {
    const { data: { session } } = await this.supabase.auth.getSession();
    if (!session?.access_token) throw new Error('Sessão expirada. Faça login novamente.');
    const form = new FormData();
    form.append('image', file);
    const res = await fetch(`${environment.apiUrl}/storage/avatar`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.access_token}` },
      body: form,
    });
    if (!res.ok) {
      const detail = await res.json().catch(() => ({}));
      throw new Error(detail?.detail || 'Falha no upload do avatar.');
    }
    const body = await res.json();
    return body.avatar_path as string;
  }

  /** URL assinada (1 h) do avatar — o bucket é privado. */
  async getAvatarUrl(): Promise<string | null> {
    const { data: { session } } = await this.supabase.auth.getSession();
    if (!session?.access_token) return null;
    const res = await fetch(`${environment.apiUrl}/storage/avatar-url`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    if (!res.ok) return null;
    const body = await res.json();
    return body.avatar_url as string;
  }

  /** Token da sessão Supabase para chamadas autenticadas à API. */
  async getAccessToken(): Promise<string> {
    const { data: { session } } = await this.supabase.auth.getSession();
    if (!session?.access_token) throw new Error('Sessão expirada. Faça login novamente.');
    return session.access_token;
  }

  /** Id do usuário da sessão atual (para o enroll de biometria). */
  async getCurrentUserId(): Promise<string | null> {
    const { data: { user } } = await this.supabase.auth.getUser();
    return user?.id ?? null;
  }

  /**
   * Simulates a Google Login flow.
   */
  loginWithGoogle(): Observable<boolean> {
    console.log(`[AuthService] Initializing Google Auth with Client ID: ${AUTH_CONFIG.google.clientId}`);
    return timer(2000).pipe(
      tap(() => this.mockUserLoginMock('free')), // START AS FREE TO TEST UPGRADE FLOW
      map(() => true)
    );
  }

  /**
   * Simulates a Facebook Login flow.
   */
  loginWithFacebook(): Observable<boolean> {
    console.log(`[AuthService] Initializing Facebook Auth with App ID: ${AUTH_CONFIG.facebook.appId}`);
    return timer(1800).pipe(
      tap(() => this.mockUserLoginMock('free')), // START AS FREE
      map(() => true)
    );
  }

  loginWithEmail(payload: any): Observable<boolean> {
    // Simulate API call
    return timer(1500).pipe(
      tap(() => this.mockUserLoginMock('free')), // START AS FREE
      map(() => true)
    );
  }

  /**
   * Updates the user's plan (e.g. after Checkout)
   */
  upgradePlan(newPlan: PlanType) {
    this.currentUser.update(user => user ? { ...user, planId: newPlan } : null);
  }

  logout() {
    this.currentUser.set(null);
  }

  private mockUserLogin(apiUser: any, plan: PlanType) {
    this.currentUser.set({
      id: apiUser.id,
      name: `${apiUser.firstName} ${apiUser.lastName}`,
      email: apiUser.email,
      role: apiUser.role === 'DOCTOR' ? 'doctor' : 'patient',
      planId: plan,
      avatar: apiUser.photo || apiUser.photoUrl || 'https://picsum.photos/seed/user/200/200'
    });
  }

  private mockUserLoginMock(plan: PlanType) {
    this.currentUser.set({
      id: 'u_12345',
      name: 'Alex Johnson',
      email: 'alex@clyro.com',
      role: 'patient',
      planId: plan,
      avatar: 'https://picsum.photos/seed/alex/200/200'
    });
  }
}
