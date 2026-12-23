import Link from "next/link";

import { PasswordFields } from "@/components/password-fields";
import { RoleCheckboxes } from "@/components/role-checkboxes";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { ActionBar } from "@/components/ui/action-bar";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { primaryActionClass } from "@/components/ui/page-template";
import { PanelGroup, SidePanel } from "@/components/ui/side-panel";
import { Tabs } from "@/components/ui/tabs";

import { bricolage, inter } from "../reception/fonts";
import "./equipo-tokens.css";

const inputClass =
  "mt-1 block min-h-[var(--eq-control-h,44px)] w-full rounded-[var(--eq-radius-btn,12px)] border border-[var(--eq-line,#E4E4DF)] bg-white px-3 py-2 text-base text-[var(--eq-ink,#1C2624)] outline-none focus:border-[var(--eq-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20 sm:text-sm";

import {
  createTeamMember,
  resetMemberPassword,
  setMemberPosPoints,
  setMemberRoles,
  setMemberStatus,
} from "./actions";
import { DeleteMemberButton } from "./delete-member-button";
import { PosPointsForm } from "./pos-points-form";

// Equipo del hotel: solo los usuarios de ESTE hotel. Paquete 20, Fase C:
// pestañas Personas · Roles (en la URL), personas en filas y panel lateral.

type TeamMember = {
  user_id: string;
  email: string;
  full_name: string;
  is_platform_admin: boolean;
  membership_id: string;
  role_code: string;
  role_name: string;
  status: "active" | "disabled";
};

type RoleRow = { id: string; code: string; name: string };
type PermissionRow = { module: string; action: string; description: string | null };

/** Nombre de cada grupo de permisos, en el glosario del panel. */
const PERMISSION_MODULES: Record<string, string> = {
  bookings: "Reservas",
  reception: "Recepción",
  guests: "Huéspedes",
  rooms: "Habitaciones",
  rates: "Tarifas",
  payments: "Pagos",
  charges: "Cargos a la cuenta",
  housekeeping: "Limpieza",
  maintenance: "Mantenimiento",
  notes: "Novedades",
  pos: "Comercio",
  agenda: "Agenda de eventos",
  reports: "Reportes",
  website: "Sitio web",
  settings: "Configuración",
  staff: "Equipo",
  audit: "Auditoría",
  backup: "Respaldo",
};
const MODULE_ORDER = Object.keys(PERMISSION_MODULES);

const TEAM_TABS = ["personas", "roles"] as const;
type TeamTab = (typeof TEAM_TABS)[number];

function teamHref(hotelId: string, params: Record<string, string | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) search.set(key, value);
  const qs = search.toString();
  return `/dashboard/${hotelId}/team${qs ? `?${qs}` : ""}`;
}

export default async function TeamPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{ ok?: string; error?: string; tab?: string; edit?: string; nuevo?: string; q?: string }>;
}) {
  const { hotelId } = await params;
  const query = await searchParams;
  const { ok, error } = query;

  const hotel = await requirePermission(hotelId, "staff", "manage");

  const supabase = await createClient();
  const [staffResult, rolesResult, assignmentResult, me, pointsResult, posAssignResult, membershipsResult] =
    await Promise.all([
      supabase.rpc("hotel_list_staff", { p_hotel_id: hotelId }),
      supabase
        .from("roles")
        .select("id, code, name")
        .eq("hotel_id", hotelId)
        .order("name", { ascending: true }),
      supabase
        .from("membership_roles")
        .select("membership_id, role_id")
        .eq("hotel_id", hotelId),
      supabase.auth.getUser(),
      supabase
        .from("pos_points")
        .select("id, name, active")
        .eq("hotel_id", hotelId)
        .order("name", { ascending: true }),
      supabase
        .from("membership_pos_points")
        .select("membership_id, point_id")
        .eq("hotel_id", hotelId),
      supabase
        .from("memberships")
        .select("id, pos_points_restricted")
        .eq("hotel_id", hotelId),
    ]);

  // Roles que otorgan pos.sell/manage (para mostrar la asignación de puntos).
  const posPoints = ((pointsResult.data ?? []) as Array<{
    id: string;
    name: string;
    active: boolean;
  }>).filter((p) => p.active);
  const restrictedByMembership = new Map<string, boolean>();
  for (const row of (membershipsResult.data ?? []) as Array<{
    id: string;
    pos_points_restricted: boolean;
  }>) {
    restrictedByMembership.set(row.id, row.pos_points_restricted);
  }
  const posPointsByMembership = new Map<string, string[]>();
  for (const row of (posAssignResult.data ?? []) as Array<{
    membership_id: string;
    point_id: string;
  }>) {
    const list = posPointsByMembership.get(row.membership_id) ?? [];
    list.push(row.point_id);
    posPointsByMembership.set(row.membership_id, list);
  }
  const sellRoleCodes = new Set<string>();
  const permissionsByRole = new Map<string, PermissionRow[]>();
  {
    const roleRowsPre = (rolesResult.data ?? []) as RoleRow[];
    if (roleRowsPre.length > 0) {
      const { data: rpData } = await supabase
        .from("role_permissions")
        .select("role_id, permission:permissions(module, action, description)")
        .in(
          "role_id",
          roleRowsPre.map((r) => r.id),
        );
      const codeByIdPre = new Map(roleRowsPre.map((r) => [r.id, r.code]));
      for (const row of (rpData ?? []) as unknown as Array<{
        role_id: string;
        permission: PermissionRow | PermissionRow[] | null;
      }>) {
        const perm = Array.isArray(row.permission) ? row.permission[0] : row.permission;
        if (perm) {
          const list = permissionsByRole.get(row.role_id) ?? [];
          list.push(perm);
          permissionsByRole.set(row.role_id, list);
        }
        if (perm?.module === "pos" && (perm.action === "sell" || perm.action === "manage")) {
          const code = codeByIdPre.get(row.role_id);
          if (code) sellRoleCodes.add(code);
        }
      }
    }
  }

  const members = (staffResult.data ?? []) as TeamMember[];
  const roles = (rolesResult.data ?? []) as RoleRow[];
  const roleCodeById = new Map(roles.map((r) => [r.id, r.code]));
  const assignedCodes = new Map<string, string[]>();
  for (const row of (assignmentResult.data ?? []) as Array<{
    membership_id: string;
    role_id: string;
  }>) {
    const code = roleCodeById.get(row.role_id);
    if (!code) continue;
    const list = assignedCodes.get(row.membership_id) ?? [];
    list.push(code);
    assignedCodes.set(row.membership_id, list);
  }
  const myUserId = me.data.user?.id ?? null;
  const canAssignAdmin = hotel.roles.some((r) => r.code === "hotel_admin");
  const roleNameByCode = new Map(roles.map((r) => [r.code, r.name]));
  const codesOf = (member: TeamMember) => assignedCodes.get(member.membership_id) ?? [member.role_code];

  const tab: TeamTab = TEAM_TABS.includes(query.tab as TeamTab) ? (query.tab as TeamTab) : "personas";
  const q = (query.q ?? "").trim().toLowerCase();
  const visibleMembers = q
    ? members.filter((m) => `${m.full_name} ${m.email}`.toLowerCase().includes(q))
    : members;
  const editing = query.edit ? members.find((m) => m.membership_id === query.edit) : undefined;
  const closeHref = teamHref(hotelId, { tab: "personas", q: query.q });

  // Personas por rol (para la pestaña Roles).
  const peopleByRole = new Map<string, number>();
  for (const member of members) {
    for (const code of codesOf(member)) peopleByRole.set(code, (peopleByRole.get(code) ?? 0) + 1);
  }

  const panelAbierto = Boolean(editing || query.nuevo);

  return (
    <div
      className={`${inter.variable} ${bricolage.variable} equipo-scope -mx-4 -mt-8 space-y-6 px-4 pt-3 pb-28 sm:-mx-6 sm:px-6 lg:pb-10`}
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="eq-display text-[26px] leading-none font-extrabold text-[var(--eq-ink,#1C2624)] sm:text-3xl">
            Equipo
          </h1>
          <p className="mt-1.5 text-[13px] text-[var(--eq-muted,#5C6663)]">
            <span className="sm:hidden">Quién trabaja y qué puede hacer</span>
            <span className="hidden sm:inline">
              {`Quién trabaja en ${hotel.hotelName} y qué puede hacer cada uno. Las contraseñas se crean acá y se entregan por un canal seguro.`}
            </span>
          </p>
        </div>
        {tab === "personas" && roles.length > 0 && (
          <Link
            href={teamHref(hotelId, { tab: "personas", nuevo: "1" })}
            scroll={false}
            className={`${primaryActionClass} eq-new-desktop`}
          >
            + Nuevo usuario
          </Link>
        )}
      </header>
      <Tabs
        tone="accent"
        label="Equipo"
        activeId={tab}
        tabs={[
          { id: "personas", label: "Personas", count: members.length, href: teamHref(hotelId, { tab: "personas" }) },
          { id: "roles", label: "Roles", count: roles.length, href: teamHref(hotelId, { tab: "roles" }) },
        ]}
      />

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}

      {tab === "personas" && (
        <>
          <form role="search" action={`/dashboard/${hotelId}/team`} method="get" className="max-w-md">
            <input type="hidden" name="tab" value="personas" />
            <label className="text-xs font-bold text-[var(--eq-ink,#1C2624)]" htmlFor="team-search">
              Buscar
            </label>
            <input
              id="team-search"
              type="search"
              name="q"
              defaultValue={query.q ?? ""}
              placeholder="Buscar por nombre o email…"
              aria-label="Buscar personas por nombre o email"
              autoComplete="off"
              className={`${inputClass} sm:text-sm`}
            />
            <button type="submit" className="sr-only">
              Buscar
            </button>
          </form>

          {visibleMembers.length === 0 ? (
            <EmptyState
              title={q ? "Sin coincidencias" : "Todavía no hay usuarios en este hotel"}
              description={q ? "Probá con otro nombre o email." : "Creá el primero con «+ Nuevo usuario»."}
            />
          ) : (
            <ul className="max-w-2xl space-y-3">
              {visibleMembers.map((m) => {
                const displayName = m.full_name || "(sin nombre)";
                const initial = (m.full_name || m.email || "?").trim().charAt(0).toUpperCase();
                const disabled = m.status !== "active";
                return (
                  <li
                    key={m.membership_id}
                    className="rounded-[var(--eq-radius-card,18px)] border border-[var(--eq-line,#E4E4DF)] bg-[var(--eq-surface,#FFFFFF)] shadow-sm"
                  >
                    <Link
                      href={teamHref(hotelId, { tab: "personas", q: query.q, edit: m.membership_id })}
                      scroll={false}
                      aria-label={`Persona ${m.full_name || m.email}`}
                      className="flex items-center gap-3 p-4 outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
                    >
                      <span
                        aria-hidden="true"
                        className="eq-display grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[var(--eq-accent-soft,#E7EFED)] text-lg font-extrabold text-[var(--eq-accent,#134E48)]"
                      >
                        {initial}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2 font-bold text-[var(--eq-ink,#1C2624)]">
                          <span className="truncate">{displayName}</span>
                          {m.user_id === myUserId && <Badge tone="info">Vos</Badge>}
                          {m.is_platform_admin && <Badge tone="neutral">Admin global</Badge>}
                        </span>
                        <span className="block truncate text-sm text-[var(--eq-muted,#5C6663)]">{m.email}</span>
                        <span className="block truncate text-sm text-[var(--eq-ink,#1C2624)]">
                          {codesOf(m)
                            .map((code) => roleNameByCode.get(code) ?? code)
                            .join(", ")}
                        </span>
                        {disabled && (
                          <span className="block text-sm font-bold text-red-700">Acceso desactivado</span>
                        )}
                      </span>
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-[var(--eq-muted,#5C6663)]">
                        <path d="m9 6 6 6-6 6" />
                      </svg>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {tab === "roles" && (
        <section className="space-y-3">
          <p className="text-sm text-stone-600">
            Qué puede hacer cada rol en {hotel.hotelName}. Una persona puede tener varios roles; los roles se
            asignan en la pestaña Personas.
          </p>
          <ul className="grid gap-3 sm:grid-cols-2">
            {roles.map((role) => {
              const perms = permissionsByRole.get(role.id) ?? [];
              const count = peopleByRole.get(role.code) ?? 0;
              const groups = MODULE_ORDER.map((module) => ({
                module,
                items: perms.filter((p) => p.module === module),
              })).filter((g) => g.items.length > 0);
              return (
                <li
                  key={role.id}
                  aria-label={`Rol ${role.name}`}
                  className="rounded-[var(--eq-radius-card,18px)] border border-[var(--eq-line,#E4E4DF)] bg-[var(--eq-surface,#FFFFFF)] p-5 shadow-sm"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="eq-display text-lg font-extrabold text-[var(--eq-ink,#1C2624)]">{role.name}</p>
                    <p className="text-sm text-[var(--eq-muted,#5C6663)]">
                      {count} {count === 1 ? "persona" : "personas"}
                    </p>
                  </div>
                  <details className="mt-2">
                    <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-bold text-[var(--eq-accent,#134E48)] underline-offset-2 hover:underline">
                      Qué puede hacer ({perms.length} {perms.length === 1 ? "permiso" : "permisos"})
                    </summary>
                    <dl className="mt-2 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                      {groups.map((g) => (
                        <div key={g.module}>
                          <dt className="font-medium text-stone-800">{PERMISSION_MODULES[g.module]}</dt>
                          <dd className="text-stone-600">
                            {g.items.map((p) => p.description ?? `${p.module}.${p.action}`).join(" · ")}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </details>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {tab === "personas" && query.nuevo && roles.length > 0 && (
        <SidePanel title="Nuevo usuario" closeHref={closeHref} submit={{ form: "member-new", label: "Crear usuario" }}>
          <form id="member-new" action={createTeamMember} className="space-y-6">
            <input type="hidden" name="hotelId" value={hotelId} />
            <PanelGroup title="Datos">
              <Field label="Nombre y apellido" required>
                <input
                  name="fullName"
                  placeholder="Nombre y apellido"
                  required
                  minLength={2}
                  maxLength={120}
                  className={inputClass}
                />
              </Field>
              <Field label="Email" required>
                <input
                  name="email"
                  type="email"
                  placeholder="usuario@hotel.com"
                  required
                  autoComplete="off"
                  className={inputClass}
                />
              </Field>
            </PanelGroup>
            <PanelGroup title="Roles (al menos uno)">
              <RoleCheckboxes roles={roles} initialSelected={[]} canAssignAdmin={canAssignAdmin} />
            </PanelGroup>
            <PanelGroup title="Contraseña">
              <PasswordFields />
              <p className="text-xs text-stone-500">El usuario queda asignado únicamente a {hotel.hotelName}.</p>
            </PanelGroup>
          </form>
        </SidePanel>
      )}

      {tab === "personas" && editing && (
        <SidePanel
          title={editing.full_name || editing.email}
          subtitle={editing.email}
          closeHref={closeHref}
          footer={
            !editing.is_platform_admin && editing.user_id !== myUserId ? (
              <div className="flex flex-wrap items-start justify-between gap-2">
                <form action={setMemberStatus}>
                  <input type="hidden" name="hotelId" value={hotelId} />
                  <input type="hidden" name="membershipId" value={editing.membership_id} />
                  <input type="hidden" name="status" value={editing.status === "active" ? "disabled" : "active"} />
                  <button type="submit" className={buttonClass("secondary", "lg")}>
                    {editing.status === "active" ? "Desactivar acceso" : "Reactivar acceso"}
                  </button>
                </form>
                <DeleteMemberButton
                  hotelId={hotelId}
                  userId={editing.user_id}
                  name={editing.full_name || editing.email}
                />
              </div>
            ) : undefined
          }
        >
          <p>
            <Badge tone={editing.status === "active" ? "success" : "neutral"}>
              {editing.status === "active" ? "Acceso activo" : "Acceso desactivado"}
            </Badge>
          </p>

          {editing.is_platform_admin ? (
            <p className="text-sm text-stone-600">Su cuenta se administra desde la administración global.</p>
          ) : editing.user_id === myUserId ? (
            <p className="text-sm text-stone-600">No podés cambiar tu propio rol ni desactivar tu acceso.</p>
          ) : (
            <PanelGroup title="Roles">
              <form action={setMemberRoles} className="space-y-3">
                <input type="hidden" name="hotelId" value={hotelId} />
                <input type="hidden" name="membershipId" value={editing.membership_id} />
                <RoleCheckboxes roles={roles} initialSelected={codesOf(editing)} canAssignAdmin={canAssignAdmin} />
                <button type="submit" className={buttonClass("primary", "lg")}>
                  Guardar roles
                </button>
              </form>
            </PanelGroup>
          )}

          {!editing.is_platform_admin &&
            editing.user_id !== myUserId &&
            (() => {
              const codes = codesOf(editing);
              const isHotelAdmin = codes.includes("hotel_admin");
              const canSell = isHotelAdmin || codes.some((c) => sellRoleCodes.has(c));
              if (!canSell) return null;
              return (
                <PanelGroup title="Puntos de venta">
                  {isHotelAdmin ? (
                    <p className="text-sm text-stone-600">
                      Administrador del hotel: puede vender en todos los puntos de venta.
                    </p>
                  ) : posPoints.length === 0 ? (
                    <p className="text-sm text-stone-600">Todavía no hay puntos de venta.</p>
                  ) : (
                    <PosPointsForm
                      hotelId={hotelId}
                      membershipId={editing.membership_id}
                      points={posPoints}
                      initialRestricted={restrictedByMembership.get(editing.membership_id) ?? false}
                      initialSelected={posPointsByMembership.get(editing.membership_id) ?? []}
                      action={setMemberPosPoints}
                    />
                  )}
                </PanelGroup>
              );
            })()}

          {!editing.is_platform_admin && (
            <PanelGroup title="Contraseña">
              <details className="rounded-lg border border-stone-200 p-3">
                <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-stone-700">
                  Restablecer contraseña
                </summary>
                <form action={resetMemberPassword} className="mt-3 space-y-3">
                  <input type="hidden" name="hotelId" value={hotelId} />
                  <input type="hidden" name="userId" value={editing.user_id} />
                  <PasswordFields />
                  <button type="submit" className={buttonClass("secondary", "md")}>
                    Cambiar contraseña
                  </button>
                </form>
              </details>
            </PanelGroup>
          )}
        </SidePanel>
      )}
      {tab === "personas" && roles.length > 0 && !panelAbierto && (
        <ActionBar className="sm:hidden">
          <Link
            href={teamHref(hotelId, { tab: "personas", nuevo: "1" })}
            scroll={false}
            className="flex min-h-[var(--eq-primary-h,56px)] w-full items-center justify-center gap-2 rounded-[var(--eq-radius-btn-lg,16px)] bg-[var(--eq-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            Nuevo usuario
          </Link>
        </ActionBar>
      )}
    </div>
  );
}
