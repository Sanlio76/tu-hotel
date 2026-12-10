import { requirePlatformAdmin } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

import {
  createHotel,
  createStaffUser,
  resetStaffPassword,
  sendTestSentryError,
  setHotelStatus,
  setStaffRole,
  setStaffStatus,
} from "./actions";
import { DeleteUserButton } from "./delete-user-button";
import { PasswordFields } from "@/components/password-fields";

// Panel dinámico: sesión, permisos y datos por hotel.

type HotelRow = {
  id: string;
  slug: string;
  name: string;
  status: "active" | "suspended";
  created_at: string;
};

type RoleRow = {
  hotel_id: string | null;
  code: string;
  name: string;
};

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

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  await requirePlatformAdmin();

  // Solo visible para el admin global (esta página ya lo exige): el estado de
  // las credenciales de Supabase no debe ser público.
  const supabaseConfigured = isSupabaseConfigured();

  const { error, ok } = await searchParams;
  const supabase = await createClient();

  const { data: me } = await supabase.auth.getUser();
  const myUserId = me.user?.id ?? null;

  const [hotelsResult, staffResult, rolesResult] = await Promise.all([
    supabase
      .from("hotels")
      .select("id, slug, name, status, created_at")
      .order("created_at", { ascending: true }),
    supabase.rpc("admin_list_staff"),
    supabase
      .from("roles")
      .select("hotel_id, code, name")
      .not("hotel_id", "is", null)
      .order("name", { ascending: true }),
  ]);

  const hotels = (hotelsResult.data ?? []) as HotelRow[];
  const staff = (staffResult.data ?? []) as StaffUser[];
  const roles = (rolesResult.data ?? []) as RoleRow[];

  const rolesByHotel = new Map<string, RoleRow[]>();
  for (const role of roles) {
    if (!role.hotel_id) continue;
    const list = rolesByHotel.get(role.hotel_id) ?? [];
    list.push(role);
    rolesByHotel.set(role.hotel_id, list);
  }

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          Administración global
        </h1>
        <p className="text-sm text-stone-600">
          Alta de hoteles y de usuarios con su rol por hotel. Las contraseñas se
          generan acá y se entregan por un canal seguro. Sin acceso a datos
          personales de huéspedes.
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
          Estado del entorno
        </h2>
        <p className="mt-2 text-lg font-medium">
          {supabaseConfigured ? "Configurado" : "Sin configurar"}
        </p>
        <p className="mt-1 text-sm text-stone-600">
          {supabaseConfigured
            ? "Las credenciales de Supabase están presentes."
            : "Copiá .env.example a .env.local y completá las credenciales."}
        </p>
        <form action={sendTestSentryError} className="mt-3">
          <button
            type="submit"
            className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium transition-colors hover:bg-stone-100"
          >
            Enviar error de prueba a Sentry
          </button>
        </form>
      </section>

      <section className="rounded-xl border border-stone-200 bg-white p-5">
        <h2 className="text-sm font-semibold text-stone-500 uppercase">
          Nuevo hotel
        </h2>
        <form action={createHotel} className="mt-4 grid gap-3 sm:grid-cols-3">
          <input
            name="name"
            placeholder="Nombre del establecimiento"
            required
            className="rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
          />
          <input
            name="slug"
            placeholder="slug-del-hotel"
            required
            pattern="[a-z0-9][a-z0-9-]{1,62}"
            className="rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm outline-none focus:border-stone-900"
          />
          <button
            type="submit"
            className="rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
          >
            Crear hotel
          </button>
        </form>
        <p className="mt-2 text-xs text-stone-500">
          Se crean automáticamente los roles iniciales del establecimiento.
        </p>
      </section>

      <section className="rounded-xl border border-stone-200 bg-white p-5">
        <h2 className="text-sm font-semibold text-stone-500 uppercase">
          Nuevo usuario
        </h2>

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
                      <option
                        key={`${hotel.id}:${role.code}`}
                        value={`${hotel.id}:${role.code}`}
                      >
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
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-stone-500 uppercase">
          Usuarios ({staff.length})
        </h2>

        {staff.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
            Todavía no hay usuarios creados.
          </p>
        ) : (
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
            {staff.map((user) => (
              <li key={user.user_id} className="space-y-4 px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      {user.full_name || "(sin nombre)"}
                      {user.is_platform_admin && (
                        <span className="rounded-full bg-stone-900 px-2.5 py-0.5 text-xs font-medium text-white">
                          Admin global
                        </span>
                      )}
                    </p>
                    <p className="text-sm text-stone-600">{user.email}</p>
                  </div>

                  {!user.is_platform_admin && user.user_id !== myUserId && (
                    <DeleteUserButton
                      userId={user.user_id}
                      name={user.full_name || user.email}
                    />
                  )}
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
                        className="flex flex-wrap items-end gap-3 rounded-lg border border-stone-200 bg-stone-50 p-3"
                      >
                        <div className="min-w-40 space-y-1">
                          <p className="text-sm font-medium">
                            {membership.hotel_name}
                          </p>
                          <p className="font-mono text-xs text-stone-500">
                            {membership.hotel_slug}
                          </p>
                          <span
                            className={
                              membership.status === "active"
                                ? "inline-block rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800"
                                : "inline-block rounded-full bg-stone-200 px-2.5 py-0.5 text-xs font-medium text-stone-700"
                            }
                          >
                            {membership.status === "active"
                              ? "Acceso activo"
                              : "Acceso desactivado"}
                          </span>
                        </div>

                        <form
                          action={setStaffRole}
                          className="flex items-end gap-2"
                        >
                          <input
                            type="hidden"
                            name="membershipId"
                            value={membership.id}
                          />
                          <label className="space-y-1">
                            <span className="block text-xs font-medium text-stone-600">
                              Rol
                            </span>
                            <select
                              name="roleCode"
                              defaultValue={membership.role_code}
                              className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-stone-900"
                            >
                              {(rolesByHotel.get(membership.hotel_id) ?? []).map(
                                (role) => (
                                  <option key={role.code} value={role.code}>
                                    {role.name}
                                  </option>
                                ),
                              )}
                            </select>
                          </label>
                          <button
                            type="submit"
                            className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium transition-colors hover:bg-stone-100"
                          >
                            Guardar rol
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
                    <input
                      type="hidden"
                      name="userId"
                      value={user.user_id}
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
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-stone-500 uppercase">
          Hoteles ({hotels.length})
        </h2>

        {hotels.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
            Todavía no hay hoteles creados.
          </p>
        ) : (
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
            {hotels.map((hotel) => (
              <li
                key={hotel.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
              >
                <div>
                  <p className="font-medium">{hotel.name}</p>
                  <p className="font-mono text-xs text-stone-500">
                    {hotel.slug}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <span
                    className={
                      hotel.status === "active"
                        ? "rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-medium text-emerald-800"
                        : "rounded-full bg-stone-200 px-2.5 py-1 text-xs font-medium text-stone-700"
                    }
                  >
                    {hotel.status === "active" ? "Activo" : "Suspendido"}
                  </span>

                  <form action={setHotelStatus}>
                    <input type="hidden" name="hotelId" value={hotel.id} />
                    <input
                      type="hidden"
                      name="status"
                      value={hotel.status === "active" ? "suspended" : "active"}
                    />
                    <button
                      type="submit"
                      className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium transition-colors hover:bg-stone-100"
                    >
                      {hotel.status === "active" ? "Suspender" : "Reactivar"}
                    </button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
