"use client";

/**
 * Clyro Med — Login (Etapa 3, funcional).
 *
 * Supabase Auth (e-mail + senha) → garante a linha de perfil em `users`
 * (ensureUserProfile) → grava no auth-store → vai para /dashboard.
 * Se o perfil não puder ser persistido (falta a política INSERT do RLS
 * — Etapa 4), o login continua com perfil transitório e o painel mostra
 * o aviso (sessionStorage "clyro-med-profile-warning").
 */
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { ensureUserProfile, signInWithEmail } from "@/lib/supabase/auth";
import { useAuthStore } from "@/stores/auth-store";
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

export default function LoginPage() {
  const router = useRouter();
  const setUser = useAuthStore((state) => state.setUser);
  const setLoading = useAuthStore((state) => state.setLoading);
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    setLoading(true);
    try {
      const { data, error: signInError } = await signInWithEmail(email, password);
      if (signInError) throw new Error(signInError.message);
      if (!data.user) throw new Error("Não foi possível autenticar.");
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
      setError(err instanceof Error ? err.message : "Falha no login.");
    } finally {
      setBusy(false);
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col items-center justify-center px-4 py-16">
      <Card className="w-full">
        <CardHeader>
          <CardTitle className="text-2xl">Entrar na Clyro Med</CardTitle>
          <CardDescription>
            Acesse com seu e-mail e senha. Seus dados de saúde são protegidos
            por controle de acesso e auditoria.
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
              <Label htmlFor="password">Senha</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                placeholder="Sua senha"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </div>
            {error && (
              <p role="alert" className="rounded-xl border border-destructive/50 bg-destructive/10 p-3 text-sm">
                {error}
              </p>
            )}
            <Button type="submit" className="w-full" disabled={busy || !isSupabaseConfigured}>
              {busy ? "Entrando..." : "Entrar"}
            </Button>
          </form>
          <p className="mt-6 text-center text-sm text-muted-foreground">
            Ainda não tem conta?{" "}
            <Link href="/register" className="font-medium text-primary underline-offset-4 hover:underline">
              Criar conta
            </Link>
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
