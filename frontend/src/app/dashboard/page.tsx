"use client";

/**
 * Clyro Med — Painel (Etapa 3, shell funcional).
 *
 * Lê o usuário do auth-store. Se não houver sessão no store, tenta
 * restaurar pela sessão do Supabase Auth; sem sessão, volta para /login.
 * Mostra o aviso de perfil não persistido (quando a política INSERT do
 * RLS ainda não existe — Etapa 4) e os atalhos das 16 rotas do app.
 */
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import { ensureUserProfile, signOut } from "@/lib/supabase/auth";
import { useAuthStore } from "@/stores/auth-store";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const SECTIONS = [
  { href: "/profile", title: "Perfil", description: "Seus dados e plano" },
  { href: "/appointments", title: "Consultas", description: "Agendar e acompanhar consultas" },
  { href: "/records", title: "Prontuário", description: "Seus registros de saúde" },
  { href: "/exams", title: "Exames", description: "Laudos e resultados" },
  { href: "/biometrics", title: "Biometria", description: "Verificação facial e liveness" },
  { href: "/predictive", title: "Diagnóstico preditivo", description: "Avaliação de risco por especialidade" },
  { href: "/telemedicine", title: "Telemedicina", description: "Consultas por vídeo" },
  { href: "/geriatrics", title: "Geriatria", description: "Cuidado especializado do idoso" },
  { href: "/imc", title: "IMC", description: "Índice de massa corporal" },
  { href: "/data-portal", title: "Portal de dados", description: "Estatísticas anonimizadas (B2G/B2B)" },
  { href: "/reports", title: "Relatórios", description: "Relatórios clínicos e preditivos" },
  { href: "/vault", title: "Cofre", description: "Documentos protegidos" },
  { href: "/admin", title: "Administração", description: "Painel administrativo" },
  { href: "/quantum", title: "Quantum", description: "Otimização quântica (congelado no MVP)" },
] as const;

export default function DashboardPage() {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const logout = useAuthStore((state) => state.logout);
  const setUser = useAuthStore((state) => state.setUser);
  const [checking, setChecking] = React.useState(true);
  const [profileWarning, setProfileWarning] = React.useState<string | null>(null);

  React.useEffect(() => {
    const warning = window.sessionStorage.getItem("clyro-med-profile-warning");
    if (warning) setProfileWarning(warning);
    if (isAuthenticated && user) {
      setChecking(false);
      return;
    }
    let cancelled = false;
    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (cancelled) return;
        if (!data.session?.user) {
          router.push("/login");
          return;
        }
        const { profile, persisted, error } = await ensureUserProfile(data.session.user);
        if (cancelled) return;
        if (profile) {
          if (!persisted) {
            window.sessionStorage.setItem(
              "clyro-med-profile-warning",
              error ?? "Perfil não gravado em `users`."
            );
            setProfileWarning(error ?? "Perfil não gravado em `users`.");
          }
          setUser(profile);
        } else {
          router.push("/login");
        }
        setChecking(false);
      })
      .catch(() => {
        if (!cancelled) router.push("/login");
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, user, router, setUser]);

  async function handleLogout() {
    await signOut();
    logout();
    router.push("/login");
  }

  if (checking || !user) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col items-center justify-center px-4">
        <p className="text-muted-foreground">Carregando seu painel...</p>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10">
      <header className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">
            Olá, {user.firstName || "bem-vindo(a)"}
          </h1>
          <p className="mt-1 text-muted-foreground">
            {user.email} · {user.role === "DOCTOR" ? "Médico" : user.role === "ADMIN" ? "Admin" : "Paciente"} · Plano {user.planId}
            {user.biometricVerified ? " · Biometria verificada" : ""}
          </p>
        </div>
        <Button variant="outline" onClick={handleLogout}>
          Sair
        </Button>
      </header>

      {profileWarning && (
        <p role="alert" className="mb-6 rounded-xl border border-destructive/50 bg-destructive/10 p-4 text-sm">
          Aviso: seu perfil ainda não foi gravado no banco ({profileWarning}).
          O acesso continua funcionando, mas o cadastro precisa da política
          INSERT do RLS (Etapa 4).
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {SECTIONS.map((section) => (
          <Link key={section.href} href={section.href}>
            <Card className="h-full transition-colors hover:border-primary/60">
              <CardHeader>
                <CardTitle className="text-lg">{section.title}</CardTitle>
                <CardDescription>{section.description}</CardDescription>
              </CardHeader>
              <CardContent>
                <span className="text-sm text-muted-foreground">
                  {section.href === "/quantum"
                    ? "Congelado no MVP"
                    : "Abrir →"}
                </span>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </main>
  );
}
