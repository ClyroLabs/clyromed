import { createFileRoute, Link, Outlet, redirect, useNavigate, useRouterState } from "@tanstack/react-router";
import { PrefsControls } from "@/components/PrefsControls";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Menu, MessageCircle, Headset } from "lucide-react";
import { useState as useMenuState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { SessionContext, ROLE_LABEL, profileIdentification, workspaceLabel, type AppRole, type SessionCtx } from "@/lib/session";
import { Building2, FileStack, Gauge, LogOut, PlusCircle, ScanLine, Settings, ShieldCheck, Stamp, UserCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { asModule, MODULE_LABEL, MODULE_OPENERS } from "@/lib/modules";
import { clearLoginCheck, isLoginChecked } from "@/lib/login-check";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
    if (location.pathname !== "/verificacao") {
      if (!isLoginChecked(data.user.id)) throw redirect({ to: "/verificacao" });
    }
    return { user: data.user };
  },
  component: Layout,
});

function Layout() {
  const { user } = Route.useRouteContext();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const { data } = useQuery({
    queryKey: ["me", user.id],
    queryFn: async () => {
      const [{ data: profile }, { data: roles }] = await Promise.all([
        supabase.from("profiles").select("full_name,email,tenant_id,tenants(name,module)").eq("id", user.id).maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", user.id),
      ]);
      return { profile, roles: (roles ?? []).map((r) => r.role as AppRole) };
    },
  });

  const ctx: SessionCtx | null = useMemo(() => {
    if (!data) return null;
    const roles = data.roles;
    return {
      userId: user.id,
      email: user.email ?? "",
      ...profileIdentification(data.profile?.full_name, user.email ?? ""),
      tenantName: workspaceLabel(data.profile?.tenants?.name),
      tenantId: (data.profile as any)?.tenant_id ?? "",
      module: asModule((data.profile as any)?.tenants?.module),
      roles,
      has: (...r) => r.some((x) => roles.includes(x)),
      isStaff: roles.some((r) => ["analista", "admin", "cartorio", "gestor_empresa", "operador_empresa", "tecnico", "juridico", "fiscal", "atendimento"].includes(r)),
    };
  }, [data, user]);

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    clearLoginCheck();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  const [menuOpen, setMenuOpen] = useMenuState(false);
  if (!ctx) return <div className="flex min-h-screen items-center justify-center text-muted-foreground">Carregando…</div>;

  const nav = [
    { to: "/painel", label: "Painel", icon: Gauge, show: true },
    { to: "/processos", label: "Processos", icon: FileStack, show: true },
    { to: "/analisar", label: "Analisar documento", icon: ScanLine, show: true },
    { to: "/assistente", label: "Assistente", icon: MessageCircle, show: true },
    { to: "/atendimento", label: "Central de atendimento", icon: Headset, show: ctx.has("admin", "analista", "gestor_empresa", "tecnico", "juridico", "fiscal", "atendimento") },
    { to: "/processos/novo", label: "Novo processo", icon: PlusCircle, show: ctx.has(...MODULE_OPENERS[ctx.module]) },
    { to: "/cartorio", label: "Cartório", icon: Stamp, show: ctx.module === "gov" && ctx.has("cartorio", "admin") },
    { to: "/admin", label: "Administração", icon: Settings, show: ctx.has("admin") },
    { to: "/admin-verificacoes", label: "Verificações", icon: UserCheck, show: ctx.has("admin") },
    { to: "/seguranca", label: "Segurança", icon: ShieldCheck, show: true },
  ] as const;

  if (path === "/verificacao")
    return (
      <SessionContext.Provider value={ctx}>
        <Outlet />
      </SessionContext.Provider>
    );

  return (
    <SessionContext.Provider value={ctx}>
      <div className="flex min-h-screen">
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-sidebar text-sidebar-foreground md:flex">
          <Link to="/" className="flex items-center gap-2 px-5 py-5 font-display text-lg font-semibold text-sidebar-accent-foreground">
            <ScanLine className="h-5 w-5 text-sidebar-primary" /> IntelScan Doc
          </Link>
          <div className="mx-5 mb-4 flex items-center gap-2 rounded-md bg-sidebar-accent px-3 py-2 text-xs">
            <Building2 className="h-4 w-4 shrink-0 text-sidebar-primary" /> <span className="min-w-0 leading-relaxed">{ctx.tenantName}</span><span className="ml-auto shrink-0 rounded bg-sidebar-primary/20 px-1.5 py-0.5 text-[10px] font-semibold text-sidebar-primary">{ctx.module === "gov" ? "GOV/B2G" : "B2B2C"}</span>
          </div>
          <nav className="flex-1 space-y-1 px-3">
            {nav.filter((n) => n.show).map((n) => {
              const active = n.to === "/processos" ? path === "/processos" || (path.startsWith("/processos/") && path !== "/processos/novo") : path.startsWith(n.to);
              return (
                <Link key={n.to} to={n.to} className={cn("flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors hover:bg-sidebar-accent", active && "bg-sidebar-accent text-sidebar-accent-foreground")}>
                  <n.icon className={cn("h-4 w-4", active && "text-sidebar-primary")} /> {n.label}
                </Link>
              );
            })}
          </nav>
          <div className="border-t border-sidebar-border p-4 text-xs">
            <p className="truncate font-medium text-sidebar-accent-foreground">{ctx.name}</p>
            <p className="mt-1 truncate opacity-70">{ctx.roles.map((r) => ROLE_LABEL[r]).join(" · ")}</p>
            <div className="mt-3 flex items-center justify-between">
              <button onClick={signOut} className="flex items-center gap-2 opacity-80 hover:opacity-100">
                <LogOut className="h-3.5 w-3.5" /> Sair
              </button>
              <PrefsControls className="text-sidebar-foreground [&_button:hover]:bg-sidebar-accent [&_button:hover]:text-sidebar-accent-foreground" />
            </div>
          </div>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b bg-card/95 px-4 py-2.5 backdrop-blur md:hidden">
            <Link to="/painel" className="flex min-w-0 items-center gap-2 font-display font-semibold">
              <ScanLine className="h-5 w-5 shrink-0 text-primary" /> <span className="truncate">IntelScan Doc</span>
            </Link>
            <div className="flex items-center gap-1">
              <PrefsControls />
              <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
                <SheetTrigger asChild>
                  <Button variant="ghost" size="icon" aria-label="Abrir menu"><Menu className="h-5 w-5" /></Button>
                </SheetTrigger>
                <SheetContent side="left" className="w-72 border-sidebar-border bg-sidebar p-0 text-sidebar-foreground">
                  <SheetTitle className="flex items-center gap-2 px-5 py-5 font-display text-lg text-sidebar-accent-foreground"><ScanLine className="h-5 w-5 text-sidebar-primary" /> IntelScan Doc</SheetTitle>
                  <p className="mx-5 mb-3 rounded-md bg-sidebar-accent px-3 py-2 text-xs leading-relaxed">{ctx.tenantName}</p>
                  <nav className="space-y-1 px-3">
                    {nav.filter((n) => n.show).map((n) => (
                      <Link key={n.to} to={n.to} onClick={() => setMenuOpen(false)} className={cn("flex items-center gap-3 rounded-md px-3 py-2.5 text-sm hover:bg-sidebar-accent", path.startsWith(n.to) && "bg-sidebar-accent text-sidebar-accent-foreground")}>
                        <n.icon className="h-4 w-4" /> {n.label}
                      </Link>
                    ))}
                  </nav>
                  <div className="mt-4 border-t border-sidebar-border p-5 text-xs">
                    <p className="truncate font-medium text-sidebar-accent-foreground">{ctx.name}</p>
                    <p className="mt-1 text-sidebar-foreground/70">{ctx.roles.map((r) => ROLE_LABEL[r]).join(" · ")}</p>
                    <button onClick={signOut} className="mt-3 flex items-center gap-2 opacity-80 hover:opacity-100"><LogOut className="h-3.5 w-3.5" /> Sair</button>
                  </div>
                </SheetContent>
              </Sheet>
            </div>
          </header>
          <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
            <Outlet />
          </main>
          {!path.startsWith("/assistente") && (
            <Link to="/assistente" aria-label="Abrir assistente" title="Assistente IntelScan" className="fixed bottom-5 right-5 z-40 flex h-12 w-12 items-center justify-center rounded-full border border-accent/60 bg-primary text-accent shadow-lg transition-all hover:-translate-y-0.5 hover:shadow-[var(--glow-accent)]">
              <MessageCircle className="h-5 w-5" />
            </Link>
          )}
        </div>
      </div>
    </SessionContext.Provider>
  );
}
