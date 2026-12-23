import Link from "next/link";
import { notFound } from "next/navigation";

import { ALL_MODULE_KEYS, HOTEL_MODULES, isModuleEnabled } from "@/lib/hotel-modules";
import { requirePlatformAdminPage } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatDateEsAr } from "@/lib/date-format";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs } from "@/components/ui/tabs";

import { setHotelCity, setHotelModules, setHotelStatusFromPlatform } from "../../actions";

const TABS = [
  { id: "general", label: "General" },
  { id: "modulos", label: "Módulos" },
  { id: "usuarios", label: "Usuarios" },
  { id: "web", label: "Web y dominio" },
  { id: "cobros", label: "Cobros" },
  { id: "auditoria", label: "Auditoría" },
] as const;

type TabId = (typeof TABS)[number]["id"];

/** Detalle sin datos personales de huéspedes (nunca renderizar detail crudo). */
function safeDetail(detail: unknown): Record<string, unknown> {
  if (!detail || typeof detail !== "object" || Array.isArray(detail)) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(detail as Record<string, unknown>)) {
    if (/guest|huésped|email|phone|teléfono|nombre/i.test(k)) continue;
    out[k] = v;
  }
  return out;
}

export default async function AdminHotelDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; ok?: string; error?: string }>;
}) {
  const { id } = await params;
  const { tab, ok, error } = await searchParams;
  const activeTab: TabId = TABS.some((t) => t.id === tab)
    ? (tab as TabId)
    : "general";

  await requirePlatformAdminPage();

  const admin = createAdminClient();

  const { data: hotel } = await admin
    .from("hotels")
    .select("id, name, slug, status, published, timezone, currency, city, enabled_modules, settings, created_at")
    .eq("id", id)
    .maybeSingle();
  if (!hotel) notFound();

  const settings = (hotel.settings ?? {}) as Record<string, unknown>;
  const modulesConfigured = settings.modules_configured === true;
  const hotelLike = {
    enabledModules: hotel.enabled_modules ?? [],
    modulesConfigured,
  };

  const { data: domains } = await admin
    .from("hotel_domains")
    .select("domain, kind, verified, created_at")
    .eq("hotel_id", id)
    .order("created_at", { ascending: true });

  const { data: account } = await admin
    .from("hotel_payment_accounts")
    .select("enabled, sandbox, access_token_secret_id, webhook_secret_secret_id")
    .eq("hotel_id", id)
    .maybeSingle();

  const { data: memberships } = await admin
    .from("memberships")
    .select("id, status, profiles(full_name, email), roles(code, name)")
    .eq("hotel_id", id)
    .order("created_at", { ascending: true });

  const { data: roleAssignments } = await admin
    .from("membership_roles")
    .select("membership_id, roles(name)")
    .eq("hotel_id", id);
  const roleNamesByMembership = new Map<string, string[]>();
  for (const row of (roleAssignments ?? []) as Array<{
    membership_id: string;
    roles: { name: string } | { name: string }[] | null;
  }>) {
    const role = Array.isArray(row.roles) ? row.roles[0] : row.roles;
    if (!role?.name) continue;
    const list = roleNamesByMembership.get(row.membership_id) ?? [];
    list.push(role.name);
    roleNamesByMembership.set(row.membership_id, list);
  }

  const { data: audit } = await admin
    .from("audit_log")
    .select("id, actor_user_id, action, entity, entity_id, detail, created_at")
    .eq("hotel_id", id)
    .order("created_at", { ascending: false })
    .limit(50);

  const actorIds = Array.from(
    new Set((audit ?? []).map((a) => a.actor_user_id).filter(Boolean)),
  ) as string[];
  const { data: actors } = actorIds.length
    ? await admin.from("profiles").select("id, email").in("id", actorIds)
    : { data: [] };
  const actorEmail = new Map(
    ((actors ?? []) as Array<{ id: string; email: string }>).map((a) => [
      a.id,
      a.email,
    ]),
  );

  const tabHref = (tabId: string) =>
    `/admin/hoteles/${id}?tab=${tabId}`;

  return (
    <div className="space-y-8">
      <PageHeader
        breadcrumb={
          <>
            <Link href="/admin/hoteles" className="hover:text-stone-900">
              Hoteles
            </Link>
            {" · "}
            <span className="text-stone-700">{hotel.name}</span>
          </>
        }
        title={hotel.name}
        description={`Slug ${hotel.slug} · alta ${formatDateEsAr(hotel.created_at.slice(0, 10))}`}
        actions={
          <Badge tone={hotel.status === "active" ? "success" : "neutral"}>
            {hotel.status === "active" ? "Activo" : "Suspendido"}
          </Badge>
        }
      />

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}

      <Tabs
        activeId={activeTab}
        tabs={TABS.map((t) => ({ ...t, href: tabHref(t.id) }))}
      />

      {activeTab === "general" && (
        <Card title="General" description="Datos del establecimiento y su estado.">
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-stone-500">Nombre</dt>
              <dd className="mt-0.5">{hotel.name}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-stone-500">Slug</dt>
              <dd className="mt-0.5 font-mono">{hotel.slug}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-stone-500">Zona horaria</dt>
              <dd className="mt-0.5">{hotel.timezone}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-stone-500">Moneda</dt>
              <dd className="mt-0.5">{hotel.currency}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-stone-500">Ciudad (agenda)</dt>
              <dd className="mt-0.5">{hotel.city ?? "— sin ciudad —"}</dd>
            </div>
          </dl>
          <form action={setHotelCity} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="hotelId" value={hotel.id} />
            <label className="text-xs font-medium text-stone-600">
              Ciudad de la agenda
              <input
                name="city"
                defaultValue={hotel.city ?? ""}
                placeholder="chascomus"
                className="mt-1 block w-48 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-900"
              />
            </label>
            <button
              type="submit"
              className="rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
            >
              Guardar ciudad
            </button>
          </form>
          <form action={setHotelStatusFromPlatform} className="flex flex-wrap gap-2">
            <input type="hidden" name="hotelId" value={hotel.id} />
            <input
              type="hidden"
              name="status"
              value={hotel.status === "active" ? "suspended" : "active"}
            />
            <button
              type="submit"
              className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                hotel.status === "active"
                  ? "border border-red-300 bg-white text-red-700 hover:bg-red-50"
                  : "bg-brand-800 text-white hover:bg-brand-700"
              }`}
            >
              {hotel.status === "active" ? "Suspender hotel" : "Reactivar hotel"}
            </button>
            <Link
              href={`/dashboard/${hotel.id}/calendar`}
              className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium hover:bg-stone-100"
            >
              Entrar a su panel
            </Link>
          </form>
          <div className="mt-4 border-t border-[var(--adm-line,#E4E4DF)] pt-4">
            <h3 className="text-sm font-semibold text-stone-800">Respaldo de datos del hotel</h3>
            <p className="mt-1 text-sm text-stone-600">
              Descarga el mismo JSON que el hotel puede bajar desde Configuración
              (permiso `backup.download`): configuración, reservas, huéspedes, pagos,
              POS, contenido y archivos. <strong>Contiene datos personales</strong>; la
              descarga queda auditada a tu nombre.
            </p>
            <p className="mt-3">
              <a
                href={`/api/hotels/${hotel.id}/backup`}
                download
                className="inline-flex items-center rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
              >
                Descargar respaldo de mis datos
              </a>
            </p>
          </div>
        </Card>
      )}

      {activeTab === "modulos" && (
        <Card
          title="Módulos del panel del hotel"
          description={
            modulesConfigured
              ? "Lo desactivado no aparece en el menú ni se puede abrir (404)."
              : "Todavía no se configuró: el hotel ve todos los módulos. Guardá para fijar la selección."
          }
        >
          <form action={setHotelModules} className="space-y-4">
            <input type="hidden" name="hotelId" value={hotel.id} />
            <div className="grid gap-2 sm:grid-cols-2">
              {HOTEL_MODULES.map((m) => (
                <label
                  key={m.key}
                  className="flex items-center gap-2 rounded-lg border border-[var(--adm-line,#E4E4DF)] px-3 py-2 text-sm"
                >
                  <input
                    type="checkbox"
                    name="modules"
                    value={m.key}
                    defaultChecked={isModuleEnabled(hotelLike, m.key)}
                    className="accent-stone-900"
                  />
                  <span className="font-medium">{m.label}</span>
                  <span className="font-mono text-xs text-stone-400">{m.key}</span>
                </label>
              ))}
            </div>
            <button
              type="submit"
              className="rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
            >
              Guardar módulos
            </button>
          </form>
          <p className="text-xs text-stone-500">
            Catálogo ({ALL_MODULE_KEYS.length}): {ALL_MODULE_KEYS.join(", ")}
          </p>
        </Card>
      )}

      {activeTab === "usuarios" && (
        <Card title={`Usuarios (${memberships?.length ?? 0})`}>
          {(memberships ?? []).length === 0 ? (
            <p className="text-sm text-stone-600">
              Este hotel todavía no tiene usuarios. Crealos desde{" "}
              <Link href="/admin/usuarios" className="text-brand-800 underline">
                Usuarios
              </Link>
              .
            </p>
          ) : (
            <ul className="divide-y divide-stone-100">
              {(memberships ?? []).map((m) => {
                const profile = (
                  Array.isArray(m.profiles) ? m.profiles[0] : m.profiles
                ) as { full_name?: string | null; email?: string | null } | null;
                const role = (
                  Array.isArray(m.roles) ? m.roles[0] : m.roles
                ) as { name?: string | null } | null;
                return (
                  <li
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                  >
                    <span>
                      <span className="font-medium">{profile?.full_name || "(sin nombre)"}</span>{" "}
                      <span className="text-stone-500">{profile?.email}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      {(roleNamesByMembership.get(m.id)?.length
                        ? roleNamesByMembership.get(m.id)!
                        : role?.name
                          ? [role.name]
                          : []
                      ).map((name) => (
                        <Badge key={name} tone="neutral">
                          {name}
                        </Badge>
                      ))}
                      <Badge tone={m.status === "active" ? "success" : "neutral"}>
                        {m.status === "active" ? "Activo" : "Desactivado"}
                      </Badge>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}

      {activeTab === "web" && (
        <Card title="Web y dominio">
          <p className="text-sm text-stone-700">
            Publicación:{" "}
            <Badge tone={hotel.published ? "success" : "neutral"}>
              {hotel.published ? "Publicado" : "Sin publicar"}
            </Badge>
          </p>
          {(domains ?? []).length === 0 ? (
            <p className="text-sm text-stone-600">
              Este hotel no tiene dominios verificados todavía. El subdominio se
              crea desde el panel del hotel (Configuración → Web y dominio).
            </p>
          ) : (
            <ul className="divide-y divide-stone-100 text-sm">
              {(domains ?? []).map((d) => (
                <li key={d.domain} className="flex items-center justify-between py-2">
                  <span className="font-mono">{d.domain}</span>
                  <span className="flex items-center gap-2">
                    <Badge tone="neutral">{d.kind === "subdomain" ? "Subdominio" : "Propio"}</Badge>
                    <Badge tone={d.verified ? "success" : "warning"}>
                      {d.verified ? "Verificado" : "Pendiente"}
                    </Badge>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-stone-500">
            Seguir trabajando en el sitio desde{" "}
            <Link
              href={`/dashboard/${hotel.id}/website`}
              className="text-brand-800 underline"
            >
              el editor del hotel
            </Link>
            .
          </p>
        </Card>
      )}

      {activeTab === "cobros" && (
        <Card
          title="Cobros (Mercado Pago)"
          description="Solo estado: los secretos viven cifrados en Vault y no se muestran acá."
        >
          {!account?.access_token_secret_id ? (
            <p className="text-sm text-stone-600">
              Sin configurar: este hotel todavía no cargó su token de Mercado Pago.
            </p>
          ) : (
            <dl className="grid gap-3 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-stone-500">Modo</dt>
                <dd className="mt-0.5">
                  <Badge tone={account.sandbox ? "warning" : "info"}>
                    {account.sandbox ? "Sandbox (prueba)" : "Producción"}
                  </Badge>
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-stone-500">Cobros</dt>
                <dd className="mt-0.5">
                  <Badge tone={account.enabled ? "success" : "neutral"}>
                    {account.enabled ? "Habilitados" : "Deshabilitados"}
                  </Badge>
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-stone-500">Firma del webhook</dt>
                <dd className="mt-0.5">
                  <Badge tone={account.webhook_secret_secret_id ? "success" : "warning"}>
                    {account.webhook_secret_secret_id
                      ? "Firma verificada"
                      : "Sin clave de webhook"}
                  </Badge>
                </dd>
              </div>
            </dl>
          )}
        </Card>
      )}

      {activeTab === "auditoria" && (
        <Card title="Auditoría reciente" description="Últimas 50 acciones de este hotel.">
          {(audit ?? []).length === 0 ? (
            <p className="text-sm text-stone-600">Todavía no hay acciones registradas.</p>
          ) : (
            <ul className="divide-y divide-stone-100 text-sm">
              {(audit ?? []).map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    <span className="font-mono text-xs">{a.action}</span>{" "}
                    <span className="text-stone-500">
                      {a.entity}
                      {a.entity_id ? ` · ${String(a.entity_id).slice(0, 8)}…` : ""}
                    </span>
                  </span>
                  <span className="text-xs text-stone-500">
                    {formatDateEsAr(a.created_at.slice(0, 10))} ·{" "}
                    {actorEmail.get(a.actor_user_id ?? "") ?? "sistema"}
                    {Object.keys(safeDetail(a.detail)).length > 0 ? (
                      <span className="ml-2 font-mono">
                        {Object.entries(safeDetail(a.detail))
                          .map(([k, v]) => `${k}: ${String(v)}`)
                          .join(" · ")
                          .slice(0, 120)}
                      </span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
