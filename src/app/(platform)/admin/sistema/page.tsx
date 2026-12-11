import { headers } from "next/headers";

import { requirePlatformAdminPage } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/env";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { sendTestSentryError } from "../actions";

import packageJson from "../../../../../package.json";

export default async function AdminSystemPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { ok, error } = await searchParams;

  await requirePlatformAdminPage();

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  let health: { ok: boolean; detail: string } = {
    ok: false,
    detail: "sin respuesta",
  };
  if (host) {
    try {
      const res = await fetch(`https://${host}/api/health`, {
        cache: "no-store",
      });
      health = {
        ok: res.ok,
        detail: `HTTP ${res.status}`,
      };
    } catch {
      health = { ok: false, detail: "no se pudo consultar" };
    }
  }

  const configured = isSupabaseConfigured();

  return (
    <div className="space-y-8">
      <PageHeader
        title="Sistema"
        description="Salud y configuración del entorno de la plataforma."
      />

      {ok && <Alert tone="ok">{ok}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Salud del servicio">
          <p className="flex items-center gap-2 text-sm">
            <Badge tone={health.ok ? "success" : "danger"}>
              {health.ok ? "OK" : "Con problemas"}
            </Badge>
            <span className="text-stone-600">/api/health · {health.detail}</span>
          </p>
        </Card>

        <Card title="Entorno">
          <dl className="space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <dt className="text-stone-500">APP_ENV</dt>
              <dd className="font-mono">{process.env.APP_ENV ?? "(sin definir)"}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-stone-500">Versión</dt>
              <dd className="font-mono">v{packageJson.version}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-stone-500">Credenciales de Supabase</dt>
              <dd>
                <Badge tone={configured ? "success" : "warning"}>
                  {configured ? "Configurado" : "Sin configurar"}
                </Badge>
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-stone-500">MFA obligatorio</dt>
              <dd className="font-mono">
                {process.env.MFA_ENFORCEMENT_ENABLED ?? "(sin definir)"}
              </dd>
            </div>
          </dl>
        </Card>
      </div>

      <Card
        title="Sentry"
        description="Enviá un error controlado para verificar que las alertas llegan a tu panel de Sentry."
      >
        <form action={sendTestSentryError}>
          <button
            type="submit"
            className="rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
          >
            Enviar error de prueba a Sentry
          </button>
        </form>
      </Card>
    </div>
  );
}
