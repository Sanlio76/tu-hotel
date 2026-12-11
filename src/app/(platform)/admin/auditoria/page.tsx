import { formatDateEsAr } from "@/lib/date-format";
import { requirePlatformAdminPage } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, inputClass } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { SearchSelect } from "@/components/ui/search-select";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { parsePagination, sanitizeIlike, totalPagesFor } from "@/lib/pagination";

function safeDetail(detail: unknown): Record<string, unknown> {
  if (!detail || typeof detail !== "object" || Array.isArray(detail)) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(detail as Record<string, unknown>)) {
    if (/guest|huésped|email|phone|teléfono|nombre/i.test(k)) continue;
    out[k] = v;
  }
  return out;
}

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<{
    hotel?: string;
    actor?: string;
    action?: string;
    from?: string;
    q?: string;
    page?: string;
  }>;
}) {
  const auditParams = await searchParams;
  const { hotel, actor, action, from, q } = auditParams;
  const pagination = parsePagination(auditParams, 25);
  await requirePlatformAdminPage();

  const admin = createAdminClient();

  const { data: hotels } = await admin
    .from("hotels")
    .select("id, name, slug")
    .order("name", { ascending: true });
  const hotelName = new Map(
    ((hotels ?? []) as Array<{ id: string; name: string }>).map((h) => [
      h.id,
      h.name,
    ]),
  );

  // El filtro por actor busca por email de perfil y resuelve a ids.
  let actorIds: string[] | null = null;
  if (actor?.trim()) {
    const { data: profiles } = await admin
      .from("profiles")
      .select("id")
      .ilike("email", `%${actor.trim().replace(/[%(),]/g, "")}%`);
    actorIds = ((profiles ?? []) as Array<{ id: string }>).map((p) => p.id);
  }

  const applyAuditFilter = <T extends object>(query: T): T => {
    let next = query as unknown as {
      eq: (c: string, v: string) => typeof next;
      ilike: (c: string, v: string) => typeof next;
      gte: (c: string, v: string) => typeof next;
      in: (c: string, v: string[]) => typeof next;
      or: (f: string) => typeof next;
    };
    if (hotel) next = next.eq("hotel_id", hotel);
    if (action?.trim()) {
      next = next.ilike("action", `%${sanitizeIlike(action)}%`);
    }
    if (q?.trim()) {
      const safe = sanitizeIlike(q);
      next = next.or(`action.ilike.%${safe}%,entity.ilike.%${safe}%`);
    }
    if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) {
      next = next.gte("created_at", `${from}T00:00:00Z`);
    }
    if (actorIds) {
      next = actorIds.length
        ? next.in("actor_user_id", actorIds)
        : next.eq("actor_user_id", "00000000-0000-0000-0000-000000000000");
    }
    return next as T;
  };

  const { count: totalAudit } = await applyAuditFilter(
    admin.from("audit_log").select("id", { count: "exact", head: true }),
  );
  const total = totalAudit ?? 0;

  const { data: rows } = await applyAuditFilter(
    admin
      .from("audit_log")
      .select("id, hotel_id, actor_user_id, action, entity, entity_id, detail, created_at"),
  )
    .order("created_at", { ascending: false })
    .range(pagination.from, pagination.to - 1);

  const allActorIds = Array.from(
    new Set(
      ((rows ?? []) as Array<{ actor_user_id: string | null }>)
        .map((r) => r.actor_user_id)
        .filter(Boolean),
    ),
  ) as string[];
  const { data: actorProfiles } = allActorIds.length
    ? await admin.from("profiles").select("id, email").in("id", allActorIds)
    : { data: [] };
  const actorEmail = new Map(
    ((actorProfiles ?? []) as Array<{ id: string; email: string }>).map(
      (p) => [p.id, p.email],
    ),
  );

  return (
    <div className="space-y-8">
      <PageHeader
        title="Auditoría"
        description="Registro global de acciones. El detalle oculta datos personales de huéspedes."
      />

      <ListToolbar
        params={auditParams}
        total={total}
        page={pagination.page}
        totalPages={totalPagesFor(total, pagination.pageSize)}
        searchPlaceholder="Buscar por acción o entidad…"
        extraFilterParams={["hotel", "actor", "action"]}
      >
        {({ updateParam }) => (
          <>
            <div className="min-w-56">
              <SearchSelect
                allowEmpty
                emptyLabel="Todos"
                placeholder="Todos"
                label="Hotel"
                value={hotel ?? ""}
                onValueChange={(v) => updateParam("hotel", v)}
                options={((hotels ?? []) as Array<{ id: string; name: string; slug: string }>).map(
                  (h) => ({
                    value: h.id,
                    label: h.name,
                    description: h.slug,
                    keywords: `${h.name} ${h.slug}`,
                  }),
                )}
              />
            </div>
            <Field label="Actor (email)">
              <input
                name="actor"
                defaultValue={actor ?? ""}
                placeholder="usuario@hotel.com"
                className={inputClass}
              />
            </Field>
            <Field label="Acción">
              <input
                name="action"
                defaultValue={action ?? ""}
                placeholder="update, create…"
                className={inputClass}
              />
            </Field>
            <Field label="Desde">
              <input type="date" name="from" defaultValue={from ?? ""} className={inputClass} />
            </Field>
          </>
        )}
      </ListToolbar>

      {(rows ?? []).length === 0 ? (
        <EmptyState
          title="Sin acciones para estos filtros"
          description="Probá ampliando el rango de fechas o quitando filtros."
        />
      ) : (
        <ul className="divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white">
          {((rows ?? []) as Array<{
            id: string;
            hotel_id: string | null;
            actor_user_id: string | null;
            action: string;
            entity: string;
            entity_id: string | null;
            detail: unknown;
            created_at: string;
          }>).map((row) => (
            <li
              key={row.id}
              className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm"
            >
              <span>
                <span className="font-mono text-xs">{row.action}</span>{" "}
                <span className="text-stone-500">
                  {row.entity}
                  {row.entity_id ? ` · ${String(row.entity_id).slice(0, 8)}…` : ""}
                </span>
                {Object.keys(safeDetail(row.detail)).length > 0 ? (
                  <span className="ml-2 font-mono text-xs text-stone-400">
                    {Object.entries(safeDetail(row.detail))
                      .map(([k, v]) => `${k}: ${String(v)}`)
                      .join(" · ")
                      .slice(0, 120)}
                  </span>
                ) : null}
              </span>
              <span className="text-xs text-stone-500">
                {row.hotel_id ? (hotelName.get(row.hotel_id) ?? "Hotel") : "Plataforma"} ·{" "}
                {row.actor_user_id
                  ? (actorEmail.get(row.actor_user_id) ?? "—")
                  : "sistema"}{" "}
                · {formatDateEsAr(row.created_at.slice(0, 10))}
              </span>
            </li>
          ))}
        </ul>
      )}

      <Alert tone="info">
        La auditoría no se edita ni se borra desde acá: es el registro de quién hizo qué y cuándo.
      </Alert>
    </div>
  );
}
