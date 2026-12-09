import { PasswordFields } from "@/components/password-fields";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

import {
  createTeamMember,
  resetMemberPassword,
  setMemberRole,
  setMemberStatus,
} from "./actions";
import { DeleteMemberButton } from "./delete-member-button";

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

type RoleRow = { code: string; name: string };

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
  const [staffResult, rolesResult, me] = await Promise.all([
    supabase.rpc("hotel_list_staff", { p_hotel_id: hotelId }),
    supabase
      .from("roles")
      .select("code, name")
      .eq("hotel_id", hotelId)
      .order("name", { ascending: true }),
    supabase.auth.getUser(),
  ]);

  const members = (staffResult.data ?? []) as TeamMember[];
  const roles = (rolesResult.data ?? []) as RoleRow[];
  const myUserId = me.data.user?.id ?? null;

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          Equipo · {hotel.hotelName}
        </h1>
        <p className="text-sm text-stone-600">
          Creá usuarios y contraseñas para este hotel, cambiá roles o quitá el
          acceso. Solo se ven y se administran los usuarios de{" "}
          <span className="font-medium">{hotel.hotelName}</span>. Las contraseñas
          se generan acá y se entregan por un canal seguro.
        </p>
      </header>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800"
        >
          {error}
        </p>
      )}

      {ok && (
        <p className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-800">
          {ok}
        </p>
      )}

      <section className="rounded-xl border border-stone-200 bg-white p-5">
        <h2 className="text-sm font-semibold text-stone-500 uppercase">
          Nuevo usuario
        </h2>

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
              <select
                name="roleCode"
                required
                defaultValue=""
                className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-900"
              >
                <option value="" disabled>
                  Rol en el hotel…
                </option>
                {roles.map((role) => (
                  <option key={role.code} value={role.code}>
                    {role.name}
                  </option>
                ))}
              </select>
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
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-stone-500 uppercase">
          Usuarios del hotel ({members.length})
        </h2>

        {members.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
            Todavía no hay usuarios en este hotel.
          </p>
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
                        {isMe && (
                          <span className="rounded-full bg-brand-100 px-2.5 py-0.5 text-xs font-medium text-brand-900">
                            Vos
                          </span>
                        )}
                        {member.is_platform_admin && (
                          <span className="rounded-full bg-stone-900 px-2.5 py-0.5 text-xs font-medium text-white">
                            Admin global
                          </span>
                        )}
                      </p>
                      <p className="text-sm text-stone-600">{member.email}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={
                          member.status === "active"
                            ? "rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800"
                            : "rounded-full bg-stone-200 px-2.5 py-0.5 text-xs font-medium text-stone-700"
                        }
                      >
                        {member.status === "active"
                          ? "Acceso activo"
                          : "Acceso desactivado"}
                      </span>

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
                        action={setMemberRole}
                        className="flex items-end gap-2"
                      >
                        <input type="hidden" name="hotelId" value={hotelId} />
                        <input
                          type="hidden"
                          name="membershipId"
                          value={member.membership_id}
                        />
                        <label className="space-y-1">
                          <span className="block text-xs font-medium text-stone-600">
                            Rol
                          </span>
                          <select
                            name="roleCode"
                            defaultValue={member.role_code}
                            className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-stone-900"
                          >
                            {roles.map((role) => (
                              <option key={role.code} value={role.code}>
                                {role.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <button
                          type="submit"
                          className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium transition-colors hover:bg-stone-100"
                        >
                          Guardar rol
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
