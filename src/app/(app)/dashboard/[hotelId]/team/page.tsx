import { PasswordFields } from "@/components/password-fields";
import { RoleCheckboxes } from "@/components/role-checkboxes";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";

import {
  createTeamMember,
  resetMemberPassword,
  setMemberPosPoints,
  setMemberRoles,
  setMemberStatus,
} from "./actions";
import { DeleteMemberButton } from "./delete-member-button";
import { PosPointsForm } from "./pos-points-form";

// Equipo del hotel: solo los usuarios de ESTE hotel.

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

export default async function TeamPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { hotelId } = await params;
  const { ok, error } = await searchParams;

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
  {
    const roleRowsPre = (rolesResult.data ?? []) as RoleRow[];
    if (roleRowsPre.length > 0) {
      const { data: rpData } = await supabase
        .from("role_permissions")
        .select("role_id, permission:permissions(module, action)")
        .in(
          "role_id",
          roleRowsPre.map((r) => r.id),
        );
      const codeByIdPre = new Map(roleRowsPre.map((r) => [r.id, r.code]));
      for (const row of (rpData ?? []) as unknown as Array<{
        role_id: string;
        permission: { module: string; action: string } | { module: string; action: string }[] | null;
      }>) {
        const perm = Array.isArray(row.permission) ? row.permission[0] : row.permission;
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

  return (
    <div className="space-y-8">
      <PageHeader
        title={`Equipo · ${hotel.hotelName}`}
        description={`Creá usuarios y contraseñas para este hotel, cambiá roles o quitá el acceso. Solo se ven y se administran los usuarios de ${hotel.hotelName}. Las contraseñas se generan acá y se entregan por un canal seguro.`}
      />

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}

      <details className="rounded-2xl border border-stone-200 bg-white p-6">
        <summary className="cursor-pointer text-base font-semibold text-stone-900">
          Nuevo usuario
        </summary>

        {roles.length === 0 ? (
          <p className="mt-4 text-sm text-stone-600">
            Este hotel todavía no tiene roles configurados.
          </p>
        ) : (
          <form action={createTeamMember} className="mt-4 space-y-3">
            <input type="hidden" name="hotelId" value={hotelId} />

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
              <fieldset className="space-y-1">
                <legend className="text-xs font-medium text-stone-600">
                  Roles (tildá al menos uno)
                </legend>
                <RoleCheckboxes
                  roles={roles}
                  initialSelected={[]}
                  canAssignAdmin={hotel.roles.some((r) => r.code === "hotel_admin")}
                />
              </fieldset>
            </div>

            <PasswordFields />

            <p className="text-xs text-stone-500">
              El usuario queda asignado únicamente a {hotel.hotelName}.
            </p>

            <button
              type="submit"
              className="rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
            >
              Crear usuario
            </button>
          </form>
        )}
      </details>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-stone-900">
          Usuarios del hotel ({members.length})
        </h2>

        {members.length === 0 ? (
          <EmptyState
            title="Todavía no hay usuarios en este hotel"
            description="Creá el primero con el formulario de arriba."
          />
        ) : (
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
            {members.map((member) => {
              const isMe = member.user_id === myUserId;

              return (
                <li key={member.membership_id} className="space-y-4 px-5 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-0.5">
                      <p className="flex flex-wrap items-center gap-2 font-medium">
                        {member.full_name || "(sin nombre)"}
                        {isMe && <Badge tone="info">Vos</Badge>}
                        {member.is_platform_admin && (
                          <Badge tone="neutral">Admin global</Badge>
                        )}
                      </p>
                      <p className="text-sm text-stone-600">{member.email}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        tone={member.status === "active" ? "success" : "neutral"}
                      >
                        {member.status === "active"
                          ? "Acceso activo"
                          : "Acceso desactivado"}
                      </Badge>

                      {!member.is_platform_admin && !isMe && (
                        <DeleteMemberButton
                          hotelId={hotelId}
                          userId={member.user_id}
                          name={member.full_name || member.email}
                        />
                      )}
                    </div>
                  </div>

                  {member.is_platform_admin ? (
                    <p className="text-xs text-stone-500">
                      Su cuenta se administra desde la administración global.
                    </p>
                  ) : isMe ? (
                    <p className="text-xs text-stone-500">
                      No podés cambiar tu propio rol ni desactivar tu acceso.
                    </p>
                  ) : (
                    <div className="flex flex-wrap items-end gap-3">
                      <form
                        action={setMemberRoles}
                        className="flex flex-wrap items-end gap-2"
                      >
                        <input type="hidden" name="hotelId" value={hotelId} />
                        <input
                          type="hidden"
                          name="membershipId"
                          value={member.membership_id}
                        />
                        <fieldset className="space-y-1">
                          <legend className="text-xs font-medium text-stone-600">
                            Roles
                          </legend>
                          <RoleCheckboxes
                            roles={roles}
                            initialSelected={
                              assignedCodes.get(member.membership_id) ?? [
                                member.role_code,
                              ]
                            }
                            canAssignAdmin={hotel.roles.some(
                              (r) => r.code === "hotel_admin",
                            )}
                          />
                        </fieldset>
                        <button
                          type="submit"
                          className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium transition-colors hover:bg-stone-100"
                        >
                          Guardar roles
                        </button>
                      </form>

                      <form action={setMemberStatus}>
                        <input type="hidden" name="hotelId" value={hotelId} />
                        <input
                          type="hidden"
                          name="membershipId"
                          value={member.membership_id}
                        />
                        <input
                          type="hidden"
                          name="status"
                          value={
                            member.status === "active" ? "disabled" : "active"
                          }
                        />
                        <button
                          type="submit"
                          className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium transition-colors hover:bg-stone-100"
                        >
                          {member.status === "active"
                            ? "Desactivar acceso"
                            : "Reactivar acceso"}
                        </button>
                      </form>
                    </div>
                  )}

                  {!member.is_platform_admin &&
                    !isMe &&
                    (() => {
                      const codes =
                        assignedCodes.get(member.membership_id) ?? [member.role_code];
                      const isHotelAdmin = codes.includes("hotel_admin");
                      const canSell =
                        isHotelAdmin ||
                        codes.some((c) => sellRoleCodes.has(c));
                      if (!canSell) return null;
                      if (isHotelAdmin) {
                        return (
                          <p className="text-xs text-stone-500">
                            Administrador del hotel: puede vender en todos los
                            puntos de venta.
                          </p>
                        );
                      }
                      if (posPoints.length === 0) return null;
                      return (
                        <PosPointsForm
                          hotelId={hotelId}
                          membershipId={member.membership_id}
                          points={posPoints}
                          initialRestricted={
                            restrictedByMembership.get(member.membership_id) ?? false
                          }
                          initialSelected={
                            posPointsByMembership.get(member.membership_id) ?? []
                          }
                          action={setMemberPosPoints}
                        />
                      );
                    })()}

                  {!member.is_platform_admin && (
                    <details className="rounded-lg border border-stone-200 p-3">
                      <summary className="cursor-pointer text-xs font-medium text-stone-700">
                        Restablecer contraseña
                      </summary>
                      <form
                        action={resetMemberPassword}
                        className="mt-3 space-y-3"
                      >
                        <input type="hidden" name="hotelId" value={hotelId} />
                        <input
                          type="hidden"
                          name="userId"
                          value={member.user_id}
                        />
                        <PasswordFields />
                        <button
                          type="submit"
                          className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium transition-colors hover:bg-stone-100"
                        >
                          Cambiar contraseña
                        </button>
                      </form>
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
