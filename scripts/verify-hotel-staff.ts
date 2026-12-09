/**
 * Verificación de las funciones de equipo por hotel (migraciones 0041 y 0042).
 * Entra como el admin del hotel demo y comprueba:
 *  - hotel_list_staff devuelve solo su hotel;
 *  - no puede tocar la cuenta del admin global;
 *  - no puede cambiar su propio rol, desactivarse ni eliminarse;
 *  - puede crear un usuario de prueba, cambiarle rol/estado y eliminarlo.
 */
import { createClient } from "@supabase/supabase-js";

process.loadEnvFile(".env.local");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const email = process.env.E2E_HOTEL_ADMIN_EMAIL!;
const password = process.env.E2E_HOTEL_ADMIN_PASSWORD!;

async function main() {
  const admin = createClient(url, service, { auth: { persistSession: false } });

  const { data: hotels } = await admin
    .from("hotels")
    .select("id, slug")
    .eq("slug", "demo-giraldilla");
  const giraldilla = hotels![0];

  const user = createClient(url, anon, { auth: { persistSession: false } });
  const { error: loginError } = await user.auth.signInWithPassword({ email, password });
  if (loginError) throw loginError;

  const myId = (await user.auth.getUser()).data.user!.id;
  const myMembership = await user
    .from("memberships")
    .select("id, role_id")
    .eq("hotel_id", giraldilla.id)
    .eq("user_id", myId)
    .single();

  // 1. Lista del equipo
  const { data: staff, error: listError } = await user.rpc("hotel_list_staff", {
    p_hotel_id: giraldilla.id,
  });
  const staffRows = (staff ?? []) as Array<{ email: string; role_code: string }>;
  console.log(
    "list:",
    listError
      ? "ERR " + listError.message
      : JSON.stringify(staffRows.map((s) => `${s.email}/${s.role_code}`)),
  );

  // 2. No tocar al admin global
  const { data: adminMember } = await user
    .from("memberships")
    .select("id, user_id")
    .eq("hotel_id", giraldilla.id);
  const adminMemberRows = (adminMember ?? []) as Array<{ id: string; user_id: string }>;
  const otherId = adminMemberRows.find((m) => m.user_id !== myId)!.id;
  const global = await user
    .rpc("hotel_set_staff_membership", {
      p_hotel_id: giraldilla.id,
      p_membership_id: otherId,
      p_status: "disabled",
    });
  console.log("block global admin:", global.error ? "OK " + global.error.message : "FAIL se pudo");

  // 3. Auto-protección (rol y estado)
  const selfRole = await user.rpc("hotel_set_staff_membership", {
    p_hotel_id: giraldilla.id,
    p_membership_id: myMembership.data!.id,
    p_role_code: "reception",
  });
  console.log("self role:", selfRole.error ? "OK " + selfRole.error.message : "FAIL se cambió");

  const selfStatus = await user.rpc("hotel_set_staff_membership", {
    p_hotel_id: giraldilla.id,
    p_membership_id: myMembership.data!.id,
    p_status: "disabled",
  });
  console.log("self disable:", selfStatus.error ? "OK " + selfStatus.error.message : "FAIL se desactivó");

  // 4. Crear usuario de prueba y gestionarlo
  const stamp = Date.now();
  const testEmail = `qa.team.${stamp}@example.com`;
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: testEmail,
    password: "QaTeam-12345!",
    email_confirm: true,
  });
  if (createError || !created.user) throw new Error("create user " + createError?.message);

  const upsert = await user.rpc("hotel_upsert_staff_membership", {
    p_hotel_id: giraldilla.id,
    p_user_id: created.user.id,
    p_role_code: "reception",
    p_full_name: "QA Team",
  });
  console.log("create member:", upsert.error ? "ERR " + upsert.error.message : "OK");

  const { data: memberRow } = await user
    .from("memberships")
    .select("id")
    .eq("hotel_id", giraldilla.id)
    .eq("user_id", created.user.id)
    .single();

  const changeRole = await user.rpc("hotel_set_staff_membership", {
    p_hotel_id: giraldilla.id,
    p_membership_id: memberRow!.id,
    p_role_code: "content",
  });
  console.log("change role:", changeRole.error ? "ERR " + changeRole.error.message : "OK");

  const disable = await user.rpc("hotel_set_staff_membership", {
    p_hotel_id: giraldilla.id,
    p_membership_id: memberRow!.id,
    p_status: "disabled",
  });
  console.log("disable member:", disable.error ? "ERR " + disable.error.message : "OK");

  // 5. Intentar asignar a OTRO hotel (no debe poder)
  const { data: otros } = await admin.from("hotels").select("id").neq("id", giraldilla.id);
  if (otros && otros.length) {
    const cross = await user.rpc("hotel_upsert_staff_membership", {
      p_hotel_id: otros[0].id,
      p_user_id: created.user.id,
      p_role_code: "hotel_admin",
      p_full_name: "QA Team",
    });
    console.log("cross-hotel:", cross.error ? "OK " + cross.error.message : "FAIL se pudo");
  }

  // 6. Baja definitiva (migración 0042)
  const selfRemove = await user.rpc("hotel_remove_staff_membership", {
    p_hotel_id: giraldilla.id,
    p_user_id: myId,
  });
  console.log("self remove:", selfRemove.error ? "OK " + selfRemove.error.message : "FAIL se pudo");

  const globalRemove = await user.rpc("hotel_remove_staff_membership", {
    p_hotel_id: giraldilla.id,
    p_user_id: adminMemberRows.find((m) => m.user_id !== myId)!.user_id,
  });
  console.log(
    "remove global admin:",
    globalRemove.error ? "OK " + globalRemove.error.message : "FAIL se pudo",
  );

  const remove = await user.rpc("hotel_remove_staff_membership", {
    p_hotel_id: giraldilla.id,
    p_user_id: created.user.id,
  });
  console.log(
    "remove member (última membresía):",
    remove.error ? "ERR " + remove.error.message : `OK isLast=${remove.data}`,
  );

  // cleanup (la membresía ya se quitó; borramos la identidad)
  await admin.auth.admin.deleteUser(created.user.id);
  console.log("cleanup OK");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
