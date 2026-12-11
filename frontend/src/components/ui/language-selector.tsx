"use client";

/**
 * Seletor de idioma (Etapa 3) — criado porque `layout.tsx` importa
 * `@/components/ui/language-selector` e o módulo não existia.
 *
 * PLACEHOLDER: só persiste a escolha (localStorage) e ajusta
 * `document.documentElement.lang`. O i18n completo (textos traduzidos)
 * é trabalho posterior — o Angular tem 1368 linhas de i18n (PT/EN/ES)
 * como referência de conteúdo.
 */
import * as React from "react";
import { Button } from "@/components/ui/button";

const LANGUAGES = [
  { code: "pt-BR", label: "PT" },
  { code: "en", label: "EN" },
  { code: "es", label: "ES" },
] as const;

export function LanguageSelector() {
  const [lang, setLang] = React.useState<string>("pt-BR");

  React.useEffect(() => {
    const saved = window.localStorage.getItem("clyro-med-lang");
    if (saved) {
      setLang(saved);
      document.documentElement.lang = saved;
    }
  }, []);

  function select(code: string) {
    setLang(code);
    window.localStorage.setItem("clyro-med-lang", code);
    document.documentElement.lang = code;
  }

  return (
    <div
      className="flex items-center gap-1 rounded-full border border-border bg-card/80 p-1 shadow-lg backdrop-blur"
      role="group"
      aria-label="Idioma"
    >
      {LANGUAGES.map((language) => (
        <Button
          key={language.code}
          variant={lang === language.code ? "default" : "ghost"}
          size="sm"
          onClick={() => select(language.code)}
          aria-pressed={lang === language.code}
        >
          {language.label}
        </Button>
      ))}
    </div>
  );
}
