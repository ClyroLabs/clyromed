"use client";

/**
 * Clyro Med — Registro (Etapa 3, funcional).
 *
 * Supabase Auth signUp → garante a linha de perfil em `users`
 * (ensureUserProfile) → grava no auth-store → vai para /dashboard.
 *
 * Dois caminhos de confirmação:
 * - Se o projeto exigir confirmação por e-mail, o signUp devolve o
 *   usuário sem sessão: mostramos "confira seu e-mail" e o perfil é
 *   criado no primeiro login (ensureUserProfile).
 * - Se a sessão já vier, o perfil é criado na hora (ou o app segue com
 *   perfil transitório + aviso, quando falta a política INSERT do RLS).
 */
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { ensureUserProfile, signUpWithEmail } from "@/lib/supabase/auth";
import { useAuthStore } from "@/stores/auth-store";
import type { MedicalSpecialty } from "@/types/database";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const SPECIALTIES: MedicalSpecialty[] = [
  "general",
  "cardiology",
  "neurology",
  "dermatology",
  "orthopedics",
  "psychology",
  "nutrition",
  "pediatrics",
  "gynecology",
  "urology",
  "ophthalmology",
  "otolaryngology",
];

export default function RegisterPage() {
  const router = useRouter();
  const setUser = useAuthStore((state) => state.setUser);
  const setLoading = useAuthStore((state) => state.setLoading);
  const [firstName, setFirstName] = React.useState("");
  const [lastName, setLastName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [role, setRole] = React.useState<"PATIENT" | "DOCTOR">("PATIENT");
  const [crm, setCrm] = React.useState("");
  const [specialty, setSpecialty] = React.useState<MedicalSpecialty>("general");
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    if (password !== confirmPassword) {
      setError("As senhas não coincidem.");
      return;
    }
    if (password.length < 6) {
      setError("A senha precisa ter ao menos 6 caracteres.");
      return;
    }
    if (role === "DOCTOR" && !crm.trim()) {
      setError("Informe o CRM para o cadastro de médico.");
      return;
    }
    setBusy(true);
    setLoading(true);
    try {
      const { data, error: signUpError } = await signUpWithEmail({
        email,
        password,
        firstName,
        lastName,
        role,
        crm: role === "DOCTOR" ? crm.trim() : undefined,
        specialty: role === "DOCTOR" ? specialty : undefined,
      });
      if (signUpError) throw new Error(signUpError.message);
      if (!data.user) throw new Error("Não foi possível criar a conta.");
      if (!data.session) {
        // Confirmação por e-mail exigida pelo projeto Supabase.
        setNotice(
          "Conta criada. Confira seu e-mail para confirmar o cadastro e depois faça login — seu perfil será criado no primeiro acesso."
        );
        return;
      }
      const { profile, persisted, error: profileError } = await ensureUserProfile(data.user);
      if (!profile) throw new Error(profileError ?? "Perfil não encontrado.");
      if (!persisted) {
        window.sessionStorage.setItem(
          "clyro-med-profile-warning",
          profileError ?? "Perfil não gravado em `users`."
        );
      }
      setUser(profile);
      router.push("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha no cadastro.");
    } finally {
      setBusy(false);
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col items-center justify-center px-4 py-16">
      <Card className="w-full">
        <CardHeader>
          <CardTitle className="text-2xl">Criar conta na Clyro Med</CardTitle>
          <CardDescription>
            Cadastro de paciente ou médico. Seus dados são usados somente
            para o atendimento e protegidos conforme a LGPD.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!isSupabaseConfigured && (
            <p className="mb-4 rounded-xl border border-destructive/50 bg-destructive/10 p-4 text-sm text-destructive-foreground">
              Supabase não configurado: defina NEXT_PUBLIC_SUPABASE_URL e
              NEXT_PUBLIC_SUPABASE_ANON_KEY (ver frontend/.env.example).
            </p>
          )}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="firstName">Nome</Label>
                <Input
                  id="firstName"
                  autoComplete="given-name"
                  value={firstName}
                  onChange={(event) => setFirstName(event.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="lastName">Sobrenome</Label>
                <Input
                  id="lastName"
                  autoComplete="family-name"
                  value={lastName}
                  onChange={(event) => setLastName(event.target.value)}
                  required
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">E-mail</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="voce@exemplo.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="role">Você é</Label>
              <select
                id="role"
                value={role}
                onChange={(event) => setRole(event.target.value as "PATIENT" | "DOCTOR")}
                className="flex h-11 w-full rounded-xl border border-input bg-transparent px-4 py-2.5 text-base shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="PATIENT">Paciente</option>
                <option value="DOCTOR">Médico</option>
              </select>
            </div>
            {role === "DOCTOR" && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="crm">CRM</Label>
                  <Input
                    id="crm"
                    placeholder="Ex.: CRM/SP 123456"
                    value={crm}
                    onChange={(event) => setCrm(event.target.value)}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="specialty">Especialidade</Label>
                  <select
                    id="specialty"
                    value={specialty}
                    onChange={(event) => setSpecialty(event.target.value as MedicalSpecialty)}
                    className="flex h-11 w-full rounded-xl border border-input bg-transparent px-4 py-2.5 text-base shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {SPECIALTIES.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}
            <div className="space-y-2">
              <Label htmlFor="password">Senha</Label>
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirmPassword">Confirmar senha</Label>
              <Input
                id="confirmPassword"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                required
              />
            </div>
            {error && (
              <p role="alert" className="rounded-xl border border-destructive/50 bg-destructive/10 p-3 text-sm">
                {error}
              </p>
            )}
            {notice && (
              <p role="status" className="rounded-xl border border-border bg-muted/40 p-3 text-sm">
                {notice}
              </p>
            )}
            <Button type="submit" className="w-full" disabled={busy || !isSupabaseConfigured}>
              {busy ? "Criando conta..." : "Criar conta"}
            </Button>
          </form>
          <p className="mt-6 text-center text-sm text-muted-foreground">
            Já tem conta?{" "}
            <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
              Entrar
            </Link>
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
