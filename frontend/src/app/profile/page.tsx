"use client";

/**
 * Perfil (Etapa 5, B2/C3) — dados reais via cliente API (C1).
 *
 * - Perfil canônico em GET /auth/me (papel, biometric_verified).
 * - Avatar: upload em POST /storage/avatar (bucket `avatars`,
 *   upsert — substitui o anterior) e exibição por URL assinada
 *   em GET /storage/avatar-url. Sem avatar, mostra o estado
 *   "sem avatar" — nunca um placeholder que finja ser foto.
 * - Estados: carregando, erro legível, API não configurada e
 *   sessão expirada, via useApiQuery + ApiError.
 */
import { useRef, useState } from "react";
import { apiGet, apiPostForm, ApiError } from "@/lib/api/client";
import { useApiQuery } from "@/lib/api/use-api";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";

interface MeResponse {
  user_id: string;
  email?: string | null;
  role?: string | null;
  biometric_verified?: boolean | null;
  profile?: {
    first_name?: string;
    last_name?: string;
    avatar_url?: string | null;
  } | null;
}

interface AvatarUrlResponse {
  avatar_url: string;
  expires_in_seconds: number;
}

export default function ProfilePage() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadOk, setUploadOk] = useState(false);

  const me = useApiQuery<MeResponse>(() => apiGet<MeResponse>("/auth/me"), []);
  const avatar = useApiQuery<AvatarUrlResponse | null>(
    () =>
      apiGet<AvatarUrlResponse>("/storage/avatar-url").catch((err: unknown) => {
        // 404 = sem avatar cadastrado: estado válido, não erro.
        if (err instanceof ApiError && err.status === 404) return null;
        throw err;
      }),
    [me.data?.user_id],
  );

  async function handleAvatarFile(file: File) {
    setUploadError(null);
    setUploadOk(false);
    setUploading(true);
    try {
      const form = new FormData();
      form.append("image", file);
      await apiPostForm("/storage/avatar", form);
      setUploadOk(true);
      avatar.refetch();
      me.refetch();
    } catch (err) {
      setUploadError(
        err instanceof ApiError
          ? err.detail
          : "Não foi possível enviar o avatar.",
      );
    } finally {
      setUploading(false);
    }
  }

  if (me.isLoading) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-16">
        <p className="text-muted-foreground">Carregando perfil…</p>
      </main>
    );
  }

  if (me.isNotConfigured) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-16">
        <Card>
          <CardHeader>
            <CardTitle>Perfil</CardTitle>
            <CardDescription>
              API clínica não configurada: defina NEXT_PUBLIC_API_URL (ver
              frontend/.env.example).
            </CardDescription>
          </CardHeader>
        </Card>
      </main>
    );
  }

  if (me.error) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-16">
        <Card>
          <CardHeader>
            <CardTitle>Perfil</CardTitle>
            <CardDescription>{me.error.detail}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => me.refetch()}>Tentar novamente</Button>
          </CardContent>
        </Card>
      </main>
    );
  }

  const profile = me.data;
  const fullName =
    [profile?.profile?.first_name, profile?.profile?.last_name]
      .filter(Boolean)
      .join(" ") || profile?.email || "Usuário";
  const verified = profile?.biometric_verified === true;

  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 px-4 py-16">
      <Card>
        <CardHeader>
          <CardTitle>Perfil</CardTitle>
          <CardDescription>Seus dados, plano e preferências.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-center gap-4">
            {avatar.data?.avatar_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatar.data.avatar_url}
                alt={`Avatar de ${fullName}`}
                className="h-20 w-20 rounded-full object-cover"
              />
            ) : (
              <div className="flex h-20 w-20 items-center justify-center rounded-full bg-muted text-2xl font-bold text-muted-foreground">
                {fullName.charAt(0).toUpperCase()}
              </div>
            )}
            <div>
              <p className="text-lg font-semibold">{fullName}</p>
              <p className="text-sm text-muted-foreground">{profile?.email}</p>
              <p className="text-sm text-muted-foreground">
                Papel: {profile?.role ?? "não informado"}
              </p>
            </div>
          </div>

          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleAvatarFile(file);
                e.target.value = "";
              }}
            />
            <Button
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
            >
              {uploading ? "Enviando…" : "Trocar avatar"}
            </Button>
            <p className="mt-2 text-xs text-muted-foreground">
              JPEG, PNG ou WebP, até 5 MB. O avatar anterior é substituído.
            </p>
            {uploadOk && (
              <p className="mt-2 text-sm text-green-600">
                Avatar atualizado.
              </p>
            )}
            {uploadError && (
              <p className="mt-2 text-sm text-red-600">{uploadError}</p>
            )}
          </div>

          <div className="rounded-xl border p-4">
            <p className="font-medium">Verificação biométrica</p>
            {verified ? (
              <p className="text-sm text-green-600">
                Verificada — liveness aprovada e embedding registrado.
              </p>
            ) : (
              <p className="text-sm text-amber-600">
                Não verificada — faça a verificação na página de biometria.
                A verificação só é marcada após liveness aprovada.
              </p>
            )}
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
