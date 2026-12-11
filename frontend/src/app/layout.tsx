import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Providers } from "@/components/providers";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
});

export const metadata: Metadata = {
  title: "Clyro Med — Medical Intelligence Platform",
  description:
    "Plataforma de inteligência médica com biometria facial, diagnóstico preditivo e telemedicina avançada. Powered by AI & Quantum Computing.",
  keywords: [
    "telemedicina",
    "biometria facial",
    "diagnóstico preditivo",
    "inteligência artificial médica",
    "saúde digital",
  ],
  authors: [{ name: "Clyro Labs" }],
  openGraph: {
    title: "Clyro Med — Medical Intelligence",
    description: "AI-powered medical diagnostics platform",
    type: "website",
  },
};

import { LanguageSelector } from "@/components/ui/language-selector";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className="dark" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  // Shim for Dashlane conflict with window.ethereum getters
                  const desc = Object.getOwnPropertyDescriptor(window, 'ethereum');
                  if (desc && !desc.set && desc.get && desc.configurable) {
                    Object.defineProperty(window, 'ethereum', {
                      get: desc.get,
                      set: function(val) { console.warn('Clyro Med: Prevented extension crash on window.ethereum'); },
                      configurable: true,
                      enumerable: true
                    });
                  }
                } catch (e) {
                  console.error('Clyro Med: Extension shim failed', e);
                }
              })();
            `,
          }}
        />
      </head>
      <body className={`${inter.variable} font-sans antialiased`}>
        <Providers>
          <TooltipProvider>
            <div className="relative min-h-screen neural-bg">
              {/* Global Header / Navigation Elements */}
              <div className="fixed bottom-6 right-6 z-[100]">
                <LanguageSelector />
              </div>

              {/* Ambient Glow Effects */}
              <div className="fixed top-[-20%] left-[15%] w-[600px] h-[600px] bg-primary/5 rounded-full blur-[120px] pointer-events-none" />
              <div className="fixed bottom-[-15%] right-[20%] w-[500px] h-[500px] bg-neural/5 rounded-full blur-[100px] pointer-events-none" />

              {children}
            </div>
          </TooltipProvider>
        </Providers>
      </body>
    </html>
  );
}
