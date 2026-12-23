import Link from "next/link";

import { formatDateEsAr } from "@/lib/date-format";
import { ALL_MODULE_KEYS, isModuleEnabled } from "@/lib/hotel-modules";
import { requirePlatformAdminPage } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { parsePagination, totalPagesFor } from "@/lib/pagination";

import { CreateHotelForm } from "./create-hotel-form";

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

  const statusHref = (value: string) => {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (value) params.set("status", value);
    const qs = params.toString();
    return `/admin/hoteles${qs ? `?${qs}` : ""}`;
  };
  return (
    <div className="space-y-6">
      <header>
        <h1 className="adm-display text-3xl font-extrabold tracking-tight text-[var(--adm-ink,#1C2624)]">Hoteles</h1>
        <p className="mt-1.5 text-[13px] text-[var(--adm-muted,#5C6663)]">
          Todos los establecimientos de la plataforma. Los datos sensibles de cobro no se muestran: solo su estado.
        </p>
      </header>

      <nav aria-label="Estado" className="flex flex-wrap gap-2">
        {[
          { value: "", label: "Todos" },
          { value: "active", label: "Activos" },
          { value: "suspended", label: "Suspendidos" },
        ].map((f) => {
          const active = statusFilter === f.value;
          const count = f.value === "" ? total : undefined;
          return (
            <Link
              key={f.value || "todos"}
              href={statusHref(f.value)}
              aria-current={active ? "page" : undefined}
              className={`inline-flex min-h-[var(--adm-control-h,44px)] items-center gap-1.5 rounded-full px-4 text-sm font-bold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
                active
                  ? "bg-[var(--adm-accent,#134E48)] text-white"
                  : "border border-[var(--adm-line,#E4E4DF)] bg-[var(--adm-surface,#FFFFFF)] text-[var(--adm-ink,#1C2624)] hover:bg-[var(--adm-accent-soft,#E7EFED)]"
              }`}
            >
              {f.label}
              {count !== undefined && <span className="tabular-nums opacity-80">{count}</span>}
            </Link>
          );
        })}
      </nav>

      <ListToolbar
        params={hotelsParams}
        total={total}
        page={pagination.page}
        totalPages={totalPagesFor(total, pagination.pageSize)}
        searchPlaceholder="Buscar por nombre o slug…"
      />

      <details className="rounded-[var(--adm-radius-card,18px)] border border-[var(--adm-line,#E4E4DF)] bg-[var(--adm-surface,#FFFFFF)] p-5 shadow-sm">
        <summary className="cursor-pointer text-base font-extrabold text-[var(--adm-ink,#1C2624)]">
          Nuevo hotel
        </summary>
        <CreateHotelForm />
      </details>

      {rows.length === 0 ? (
        <EmptyState
          title="Sin hoteles para este filtro"
          description="Probá con otra búsqueda o creá el primer hotel."
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {rows.map((h) => {
            const configured =
              (h.settings as { modules_configured?: boolean } | null)?.modules_configured === true;
            const modulesText = !configured
              ? "Todos los módulos"
              : `${ALL_MODULE_KEYS.filter((k) =>
                  isModuleEnabled({ enabledModules: h.enabled_modules ?? [], modulesConfigured: true }, k),
                ).length} de ${ALL_MODULE_KEYS.length} módulos`;
            const acc = payByHotel.get(h.id);
            const cobrosBadge = !acc?.access_token_secret_id
              ? { tone: "warning" as const, text: "Cobros sin configurar" }
              : acc.sandbox
                ? { tone: "warning" as const, text: "Cobros de prueba" }
                : { tone: "neutral" as const, text: "Cobros configurados" };
            return (
              <li
                key={h.id}
                className="rounded-[var(--adm-radius-card,18px)] border border-[var(--adm-line,#E4E4DF)] bg-[var(--adm-surface,#FFFFFF)] shadow-sm"
              >
                <Link
                  href={`/admin/hoteles/${h.id}`}
                  aria-label={`Hotel ${h.name}`}
                  className="block p-4 outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
                >
                  <span className="flex items-start justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block truncate font-extrabold text-[var(--adm-ink,#1C2624)]">{h.name}</span>
                      <span className="block truncate text-sm text-[var(--adm-muted,#5C6663)]">{h.slug}</span>
                    </span>
                    <span aria-hidden="true" className="shrink-0 text-lg font-bold text-[var(--adm-muted,#5C6663)]">
                      ›
                    </span>
                  </span>
                  <span className="mt-2 flex flex-wrap gap-1.5">
                    {h.status === "suspended" ? (
                      <Badge tone="danger">Suspendido</Badge>
                    ) : (
                      <Badge tone="success">Activo</Badge>
                    )}
                    <Badge tone={h.published ? "success" : "neutral"}>
                      {h.published ? "Publicado" : "Sin publicar"}
                    </Badge>
                    <Badge tone={cobrosBadge.tone}>{cobrosBadge.text}</Badge>
                  </span>
                  <span className="mt-2 block text-[13px] text-[var(--adm-muted,#5C6663)]">
                    {modulesText} · Alta {formatDateEsAr(h.created_at.slice(0, 10))}
                    {primaryDomain.get(h.id) ? ` · ${primaryDomain.get(h.id)}` : ""}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
