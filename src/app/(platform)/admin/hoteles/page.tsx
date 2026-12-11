import Link from "next/link";

import { PasswordFields } from "@/components/password-fields";
import { formatDateEsAr } from "@/lib/date-format";
import { ALL_MODULE_KEYS, isModuleEnabled } from "@/lib/hotel-modules";
import { requirePlatformAdminPage } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, inputClass } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { parsePagination, totalPagesFor } from "@/lib/pagination";

import { createHotelWithAdmin } from "../actions";

export default async function AdminHotelsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}) {
  const hotelsParams = await searchParams;
  const { q, status } = hotelsParams;
  const pagination = parsePagination(hotelsParams, 25);
  await requirePlatformAdminPage();

  const query = (q ?? "").trim().replace(/[%(),]/g, "");
  const statusFilter =
    status === "active" || status === "suspended" ? status : "";

  const admin = createAdminClient();

  const applyHotelFilter = <T extends object>(qb: T): T => {
    let next = qb as unknown as {
      or: (f: string) => typeof next;
      eq: (c: string, v: string) => typeof next;
    };
    if (query) {
      next = next.or(`name.ilike.%${query}%,slug.ilike.%${query}%`);
    }
    if (statusFilter) {
      next = next.eq("status", statusFilter);
    }
    return next as T;
  };

  const { count: totalHotels } = await applyHotelFilter(
    admin.from("hotels").select("id", { count: "exact", head: true }),
  );
  const total = totalHotels ?? 0;

  const { data: hotels } = await applyHotelFilter(
    admin
      .from("hotels")
      .select("id, name, slug, status, published, enabled_modules, settings, created_at"),
  )
    .order("name", { ascending: true })
    .range(pagination.from, pagination.to - 1);

  const { data: domains } = await admin
    .from("hotel_domains")
    .select("hotel_id, domain")
    .eq("verified", true)
    .order("created_at", { ascending: true });
  const primaryDomain = new Map<string, string>();
  for (const d of domains ?? []) {
    if (!primaryDomain.has(d.hotel_id)) primaryDomain.set(d.hotel_id, d.domain);
  }

  const { data: accounts } = await admin
    .from("hotel_payment_accounts")
    .select("hotel_id, enabled, sandbox, access_token_secret_id, webhook_secret_secret_id");
  const payByHotel = new Map((accounts ?? []).map((a) => [a.hotel_id, a]));

  const rows = hotels ?? [];

  return (
    <div className="space-y-8">
      <PageHeader
        title="Hoteles"
        description="Todos los establecimientos de la plataforma. Los datos sensibles de cobro no se muestran: solo su estado."
      />

      <ListToolbar
        params={hotelsParams}
        total={total}
        page={pagination.page}
        totalPages={totalPagesFor(total, pagination.pageSize)}
        searchPlaceholder="Buscar por nombre o slug…"
      >
        <label className="text-sm text-stone-600">
          <span className="sr-only">Estado</span>
          <select name="status" defaultValue={statusFilter} className={inputClass}>
            <option value="">Todos</option>
            <option value="active">Activos</option>
            <option value="suspended">Suspendidos</option>
          </select>
        </label>
      </ListToolbar>

      <details className="rounded-2xl border border-stone-200 bg-white p-6">
        <summary className="cursor-pointer text-base font-semibold text-stone-900">
          Nuevo hotel
        </summary>
        <form
          action={createHotelWithAdmin}
          className="mt-4 grid max-w-2xl gap-3"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nombre del establecimiento" required>
              <input name="name" required placeholder="Nombre del establecimiento" className={inputClass} />
            </Field>
            <Field label="Slug (dirección del sitio)" required help="Letras, números y guiones. Ej.: hotel-del-mar">
              <input name="slug" required pattern="[a-z0-9][a-z0-9-]{1,62}" placeholder="slug-del-hotel" className={inputClass} />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Primer administrador: nombre" required>
              <input name="adminFullName" required placeholder="Nombre y apellido" className={inputClass} />
            </Field>
            <Field label="Primer administrador: email" required>
              <input name="adminEmail" type="email" required placeholder="admin@hotel.com" className={inputClass} />
            </Field>
          </div>
          <PasswordFields />
          <button
            type="submit"
            className="justify-self-start rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
          >
            Crear hotel
          </button>
        </form>
      </details>

      {rows.length === 0 ? (
        <EmptyState
          title="Sin hoteles para este filtro"
          description="Probá con otra búsqueda o creá el primer hotel."
        />
      ) : (
        <DataTable
          rows={rows}
          rowKey={(h) => h.id}
          columns={[
            {
              key: "hotel",
              label: "Hotel",
              render: (h) => (
                <span>
                  <Link
                    href={`/admin/hoteles/${h.id}`}
                    className="font-medium text-brand-800 hover:underline"
                  >
                    {h.name}
                  </Link>{" "}
                  <span className="font-mono text-xs text-stone-500">{h.slug}</span>
                </span>
              ),
            },
            {
              key: "status",
              label: "Estado",
              render: (h) => (
                <Badge tone={h.status === "active" ? "success" : "neutral"}>
                  {h.status === "active" ? "Activo" : "Suspendido"}
                </Badge>
              ),
            },
            {
              key: "modules",
              label: "Módulos",
              render: (h) => {
                const configured =
                  (h.settings as { modules_configured?: boolean } | null)
                    ?.modules_configured === true;
                if (!configured) return "Todos";
                const hotelLike = {
                  enabledModules: h.enabled_modules ?? [],
                  modulesConfigured: true,
                };
                const on = ALL_MODULE_KEYS.filter((k) =>
                  isModuleEnabled(hotelLike, k),
                ).length;
                return `${on} de ${ALL_MODULE_KEYS.length}`;
              },
            },
            {
              key: "published",
              label: "Sitio publicado",
              render: (h) => (
                <Badge tone={h.published ? "success" : "neutral"}>
                  {h.published ? "Publicado" : "Sin publicar"}
                </Badge>
              ),
            },
            {
              key: "domain",
              label: "Dominio",
              render: (h) => primaryDomain.get(h.id) ?? "—",
            },
            {
              key: "payments",
              label: "Cobros",
              render: (h) => {
                const acc = payByHotel.get(h.id);
                if (!acc?.access_token_secret_id) return "Sin configurar";
                const mode = acc.sandbox ? "Sandbox" : "Producción";
                const firma = acc.webhook_secret_secret_id
                  ? "firma verificada"
                  : "sin clave";
                return `${mode} · ${acc.enabled ? "habilitado" : "deshabilitado"} · ${firma}`;
              },
            },
            {
              key: "created",
              label: "Alta",
              render: (h) => formatDateEsAr(h.created_at.slice(0, 10)),
            },
          ]}
        />
      )}
    </div>
  );
}
