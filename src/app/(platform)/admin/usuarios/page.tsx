import { PasswordFields } from "@/components/password-fields";
import { RoleCheckboxes } from "@/components/role-checkboxes";
import { requirePlatformAdminPage } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { normalizeSearchText } from "@/lib/search-text";
import { parsePagination, totalPagesFor } from "@/lib/pagination";

import {
  createStaffUser,
  removeUserTotpFactor,
  setPlatformAdmin,
  resetStaffPassword,
  setStaffRoles,
  setStaffStatus,
} from "../actions";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { DeleteUserButton } from "../delete-user-button";

type StaffMembership = {
  id: string;
  hotel_id: string;
  hotel_name: string;
  hotel_slug: string;
  role_code: string;
  role_name: string;
  status: "active" | "disabled";
};

type StaffUser = {
  user_id: string;
  email: string;
  full_name: string;
  is_platform_admin: boolean;
  memberships: StaffMembership[];
};

type RoleRow = { id: string; hotel_id: string; code: string; name: string };
type HotelRow = { id: string; name: string; slug: string };

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; ok?: string; q?: string; page?: string }>;
}) {
  const usersParams = await searchParams;
  const { error, ok } = usersParams;
  const pagination = parsePagination(usersParams, 25);

  await requirePlatformAdminPage();

  const supabase = await createClient();
  const { data: me } = await supabase.auth.getUser();
  const myUserId = me.user?.id ?? null;

  const [hotelsResult, staffResult, rolesResult, assignmentsResult] =
    await Promise.all([
      supabase
        .from("hotels")
        .select("id, name, slug")
        .order("name", { ascending: true }),
      supabase.rpc("admin_list_staff"),
      supabase
        .from("roles")
        .select("id, hotel_id, code, name")
        .not("hotel_id", "is", null)
        .order("name", { ascending: true }),
      supabase.from("membership_roles").select("membership_id, role_id"),
    ]);

  // Estado 2FA por usuario (solo sí/no; la RPC solo responde a globales).
  const { data: twoFaRows } = await supabase.rpc("admin_user_2fa_status");
  const hasVerifiedTotp = new Map(
    ((twoFaRows ?? []) as Array<{ user_id: string; has_verified_totp: boolean }>).map(
      (r) => [r.user_id, r.has_verified_totp],
    ),
  );

  const hotels = (hotelsResult.data ?? []) as HotelRow[];
  const allStaff = (staffResult.data ?? []) as StaffUser[];
  const userQuery = normalizeSearchText(usersParams.q ?? "");
  const filteredStaff = userQuery
    ? allStaff.filter((u) =>
        normalizeSearchText(`${u.full_name} ${u.email}`).includes(userQuery),
      )
    : allStaff;
  const staff = filteredStaff.slice(pagination.from, pagination.to);
  const roles = (rolesResult.data ?? []) as RoleRow[];
  const rolesByHotel = new Map<string, RoleRow[]>();
  for (const role of roles) {
    const list = rolesByHotel.get(role.hotel_id) ?? [];
    list.push(role);
    rolesByHotel.set(role.hotel_id, list);
  }
  const roleCodeById = new Map(roles.map((r) => [r.id, r.code]));
  const assignedCodes = new Map<string, string[]>();
  for (const row of (assignmentsResult.data ?? []) as Array<{
    membership_id: string;
    role_id: string;
  }>) {
    const code = roleCodeById.get(row.role_id);
    if (!code) continue;
    const list = assignedCodes.get(row.membership_id) ?? [];
    list.push(code);
    assignedCodes.set(row.membership_id, list);
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title="Usuarios"
        description="Todas las cuentas de la plataforma con sus hoteles y roles. Las contraseñas se generan acá y se entregan por un canal seguro."
      />

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}

      <details className="rounded-2xl border border-stone-200 bg-white p-6">
        <summary className="cursor-pointer text-base font-semibold text-stone-900">
          Nuevo usuario
        </summary>

        {hotels.length === 0 ? (
          <p className="mt-4 text-sm text-stone-600">
            Primero creá un hotel para poder asignar usuarios.
          </p>
        ) : (
          <form action={createStaffUser} className="mt-4 space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <input
                name="fullName"
                placeholder="Nombre y apellido"
                required
                minLength={2}
                maxLength={120}
                className="rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
              />
              <input
                name="email"
                type="email"
                placeholder="usuario@hotel.com"
                required
                autoComplete="off"
                className="rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
              />
              <select
                name="hotelRole"
                required
                defaultValue=""
                className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-900"
              >
                <option value="" disabled>
                  Hotel y rol…
                </option>
                {hotels.map((hotel) => (
                  <optgroup key={hotel.id} label={hotel.name}>
                    {(rolesByHotel.get(hotel.id) ?? []).map((role) => (
                      <option key={role.code} value={`${hotel.id}:${role.code}`}>
                        {role.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>

            <PasswordFields />

            <button
              type="submit"
              className="rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
            >
              Crear usuario
            </button>
          </form>
        )}
      </details>

      <ListToolbar
        params={usersParams}
        total={filteredStaff.length}
        page={pagination.page}
        totalPages={totalPagesFor(filteredStaff.length, pagination.pageSize)}
        searchPlaceholder="Buscar por nombre o email…"
      />

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-stone-900">
          Usuarios ({filteredStaff.length})
        </h2>

        {staff.length === 0 ? (
          <EmptyState
            title={usersParams.q ? "Sin coincidencias" : "Todavía no hay usuarios"}
            description={
              usersParams.q
                ? "Probá con otro texto o limpiá la búsqueda."
                : "Creá el primero con el formulario de arriba."
            }
          />
        ) : (
          <ul className="space-y-3">
            {staff.map((user) => (
              <li
                key={user.user_id}
                className="space-y-4 rounded-[var(--adm-radius-card,18px)] border border-[var(--adm-line,#E4E4DF)] bg-[var(--adm-surface,#FFFFFF)] p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      {user.full_name || "(sin nombre)"}
                      {user.is_platform_admin && (
                        <Badge tone="neutral">Admin global</Badge>
                      )}
                      {user.is_platform_admin &&
                        (hasVerifiedTotp.get(user.user_id) ? (
                          <Badge tone="success">2FA verificado</Badge>
                        ) : (
                          <Badge tone="warning">2FA sin verificar</Badge>
                        ))}
                    </p>
                    <p className="text-sm text-stone-600">{user.email}</p>
                  </div>

                </div>

                {user.memberships.length === 0 ? (
                  <p className="text-xs text-stone-500">
                    Sin acceso a hoteles asignado.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {user.memberships.map((membership) => (
                      <li
                        key={membership.id}
                        className="flex flex-wrap items-end gap-3 rounded-[var(--adm-radius-btn-lg,16px)] border border-[var(--adm-line,#E4E4DF)] bg-[var(--adm-bg,#F7F7F5)] p-3"
                      >
                        <div className="min-w-40 space-y-1">
                          <p className="text-sm font-medium">
                            {membership.hotel_name}
                          </p>
                          <p className="font-mono text-xs text-stone-500">
                            {membership.hotel_slug}
                          </p>
                          <Badge
                            tone={
                              membership.status === "active"
                                ? "success"
                                : "neutral"
                            }
                          >
                            {membership.status === "active"
                              ? "Acceso activo"
                              : "Acceso desactivado"}
                          </Badge>
                        </div>

                        {!user.is_platform_admin && user.user_id !== myUserId && (
                          <>
                            <form
                              action={setStaffRoles}
                              className="flex flex-wrap items-end gap-2"
                            >
                              <input
                                type="hidden"
                                name="membershipId"
                                value={membership.id}
                              />
                              <fieldset className="space-y-1">
                                <legend className="text-xs font-medium text-stone-600">
                                  Roles
                                </legend>
                                <RoleCheckboxes
                                  roles={rolesByHotel.get(membership.hotel_id) ?? []}
                                  initialSelected={
                                    assignedCodes.get(membership.id) ?? [
                                      membership.role_code,
                                    ]
                                  }
                                />
                              </fieldset>
                              <button
                                type="submit"
                                className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium transition-colors hover:bg-stone-100"
                              >
                                Guardar roles
                              </button>
                            </form>

                            <form action={setStaffStatus}>
                              <input
                                type="hidden"
                                name="membershipId"
                                value={membership.id}
                              />
                              <input
                                type="hidden"
                                name="status"
                                value={
                                  membership.status === "active"
                                    ? "disabled"
                                    : "active"
                                }
                              />
                              <button
                                type="submit"
                                className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium transition-colors hover:bg-stone-100"
                              >
                                {membership.status === "active"
                                  ? "Desactivar acceso"
                                  : "Reactivar acceso"}
                              </button>
                            </form>
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                )}

                <details className="rounded-lg border border-stone-200 p-3">
                  <summary className="cursor-pointer text-xs font-medium text-stone-700">
                    Restablecer contraseña
                  </summary>
                  <form
                    action={resetStaffPassword}
                    className="mt-3 space-y-3"
                  >
                    <input type="hidden" name="userId" value={user.user_id} />
                    <PasswordFields />
                    <button
                      type="submit"
                      className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium transition-colors hover:bg-stone-100"
                    >
                      Restablecer contraseña
                    </button>
                  </form>
                </details>

                {user.user_id !== myUserId && (
                  <div className="space-y-2 rounded-[var(--adm-radius-btn-lg,16px)] border border-[var(--adm-line,#E4E4DF)] bg-[var(--adm-bg,#F7F7F5)] p-3">
                    <h3 className="adm-display text-base font-extrabold text-[var(--adm-ink,#1C2624)]">
                      Acciones delicadas
                    </h3>
                  <details className="rounded-[var(--adm-radius-btn,12px)] border border-[var(--adm-line,#E4E4DF)] bg-[var(--adm-surface,#FFFFFF)] p-3">
                    <summary className="cursor-pointer text-xs font-bold text-[var(--adm-ink,#1C2624)]">
                      Quitar 2FA (recuperación)
                    </summary>
                    <form action={removeUserTotpFactor} className="mt-3 space-y-3">
                      <input type="hidden" name="userId" value={user.user_id} />
                      <label className="block text-xs font-medium text-stone-600">
                        Motivo (queda en la auditoría)
                        <input
                          name="reason"
                          required
                          minLength={3}
                          maxLength={200}
                          placeholder="Ej. perdió el celular y el respaldo (QA)"
                          className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
                        />
                      </label>
                      <p className="text-xs text-stone-500">
                        Quita estos factores TOTP y cierra sus sesiones si había alguno
                        verificado. Al entrar deberá volver a enrolar si le corresponde.
                      </p>
                      <ConfirmSubmit
                        look="button"
                        label="Quitar 2FA"
                        question={`¿Quitar el 2FA de ${user.full_name || user.email}? Va a tener que volver a enrolar al entrar si le corresponde.`}
                        confirmLabel="Sí, quitar 2FA"
                      />
                    </form>
                  </details>
                  <details className="rounded-[var(--adm-radius-btn,12px)] border border-[var(--adm-line,#E4E4DF)] bg-[var(--adm-surface,#FFFFFF)] p-3">
                    <summary className="cursor-pointer text-xs font-bold text-[var(--adm-ink,#1C2624)]">
                      {user.is_platform_admin
                        ? "Quitar rol de administrador global"
                        : "Hacer administrador global"}
                    </summary>
                    <form action={setPlatformAdmin} className="mt-3 space-y-3">
                      <input type="hidden" name="userId" value={user.user_id} />
                      <input
                        type="hidden"
                        name="makeAdmin"
                        value={user.is_platform_admin ? "false" : "true"}
                      />
                      <label className="block text-xs font-medium text-stone-600">
                        Motivo (queda en la auditoría)
                        <input
                          name="reason"
                          required
                          minLength={3}
                          maxLength={200}
                          placeholder="Ej. segundo administrador de emergencia (QA)"
                          className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
                        />
                      </label>
                      <ConfirmSubmit
                        look="button"
                        label={
                          user.is_platform_admin
                            ? "Quitar rol de administrador global"
                            : "Hacer administrador global"
                        }
                        question={
                          user.is_platform_admin
                            ? `¿Quitar el rol de administrador global a ${user.full_name || user.email}? No se puede quitar al último global.`
                            : `¿Hacer administrador global a ${user.full_name || user.email}? Va a tener acceso total a la plataforma.`
                        }
                        confirmLabel={
                          user.is_platform_admin ? "Sí, quitar el rol" : "Sí, hacerlo global"
                        }
                      />
                    </form>
                  </details>
                  {!user.is_platform_admin && (
                    <DeleteUserButton userId={user.user_id} name={user.full_name || user.email} />
                  )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
