"use client";

/**
 * Tooltip mínimo (Etapa 3) — criado porque `layout.tsx` importa
 * `@/components/ui/tooltip` e o módulo não existia.
 *
 * Implementação própria e simples (contexto + hover/focus): não depende
 * de API de biblioteca de terceiros, que não pôde ser conferida sem
 * node_modules instalados. Uso principal hoje: envolver o app com
 * TooltipProvider no layout.
 */
import * as React from "react";
import { cn } from "@/lib/utils";

type TooltipContextValue = { open: boolean; setOpen: (open: boolean) => void };

const TooltipContext = React.createContext<TooltipContextValue | null>(null);

export function TooltipProvider({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

export function Tooltip({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  return (
    <TooltipContext.Provider value={{ open, setOpen }}>
      <span
        className="relative inline-flex"
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
      >
        {children}
      </span>
    </TooltipContext.Provider>
  );
}

export function TooltipTrigger({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

export function TooltipContent({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const ctx = React.useContext(TooltipContext);
  if (!ctx?.open) return null;
  return (
    <span
      role="tooltip"
      className={cn(
        "absolute bottom-full left-1/2 z-50 mb-2 -translate-x-1/2 whitespace-nowrap rounded-lg border border-border bg-popover px-3 py-1.5 text-xs text-popover-foreground shadow-md",
        className
      )}
    >
      {children}
    </span>
  );
}
