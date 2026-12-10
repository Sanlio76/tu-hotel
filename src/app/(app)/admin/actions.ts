"use server";

import { captureException } from "@sentry/cloudflare";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requirePlatformAdmin } from "@/lib/auth/session";
import { isAppError } from "@/lib/errors";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

function fail(message: string): never {
  redirect(`/admin?error=${encodeURIComponent(message)}`);
}

function ok(message: string): never {
  redirect(`/admin?ok=${encodeURIComponent(message)}`);
}

/** Envía un error controlado a Sentry para verificar que llegan las alertas. */
export async function sendTestSentryError() {
  await requirePlatformAdmin();

  const eventId = captureException(
    new Error("Error de prueba de Sentry desde el panel de administración"),
  );
  ok(
    `Error de prueba enviado a Sentry${eventId ? ` (evento ${eventId})` : ""}. Revisá el panel de Sentry en unos segundos.`,
  );
}

export async function createHotel(formData: FormData) {
  await requirePlatformAdmin();

  const slug = String(formData.get("slug") ?? "").trim().toLowerCase();
  const name = String(formData.get("name") ?? "").trim();

  if (!slug || !name) fail("Completá slug y nombre del hotel.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_hotel", {
    p_slug: slug,
    p_name: name,
  });

  if (error) fail(error.message);

  revalidatePath("/admin");
  redirect("/admin?ok=Hotel%20creado");
}

export async function setHotelStatus(formData: FormData) {
  await requirePlatformAdmin();

  const hotelId = String(formData.get("hotelId") ?? "");
  const status = String(formData.get("status") ?? "");

  if (!hotelId || !["active", "suspended"].includes(status)) {
    fail("Datos inválidos.");
  }

  try {
    const supabase = await createClient();
    const { error } = await supabase.rpc("set_hotel_status", {
      p_hotel_id: hotelId,
      p_status: status,
    });
    if (error) fail(error.message);
  } catch (error) {
    if (isAppError(error)) fail(error.message);
    throw error;
  }

  revalidatePath("/admin");
  redirect("/admin?ok=Estado%20actualizado");
}

const passwordSchema = z
  .string()
  .min(12, "La contraseña debe tener al menos 12 caracteres.")
  .max(72, "La contraseña no puede superar 72 caracteres.");

const createStaffSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "El nombre debe tener al menos 2 caracteres.")
    .max(120, "El nombre no puede superar 120 caracteres."),
  email: z.email("El email no es válido.").transform((value) => value.toLowerCase()),
  hotelId: z.uuid("Hotel inválido."),
  roleCode: z.string().trim().min(1, "Elegí un rol.").max(40),
  password: passwordSchema,
});

function friendlyAuthError(message: string): string {
  if (/already registered|already been registered|duplicate/i.test(message)) {
    return "Ya existe un usuario con ese email.";
  }
  if (/password/i.test(message)) {
    return "La contraseña no cumple los requisitos mínimos.";
  }
  return `No se pudo crear el usuario: ${message}`;
}

/** Alta de usuario: identidad en auth + perfil y membresía con rol en la base. */
export async function createStaffUser(formData: FormData) {
  const session = await requirePlatformAdmin();

  // El formulario envía hotel y rol en un solo campo: "hotelId:roleCode".
  const [formHotelId, formRoleCode] = String(
    formData.get("hotelRole") ?? "",
  ).split(":");

  const parsed = createStaffSchema.safeParse({
    fullName: formData.get("fullName"),
    email: formData.get("email"),
    hotelId: formHotelId,
    roleCode: formRoleCode,
    password: formData.get("password"),
  });

  if (!parsed.success) {
    fail(parsed.error.issues[0]?.message ?? "Datos inválidos.");
  }

  const { fullName, email, hotelId, roleCode, password } = parsed.data;
  const confirm = String(formData.get("passwordConfirm") ?? "");

  if (password !== confirm) fail("Las contraseñas no coinciden.");

  const admin = createAdminClient();
  const supabase = await createClient();

  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });

  if (error || !data.user) {
    fail(friendlyAuthError(error?.message ?? "error desconocido"));
  }

  const userId = data.user.id;

  const { error: rpcError } = await supabase.rpc("admin_upsert_staff_membership", {
    p_user_id: userId,
    p_hotel_id: hotelId,
    p_role_code: roleCode,
    p_full_name: fullName,
  });

  if (rpcError) {
    // Compensación: si no se pudo asignar hotel/rol, no dejamos la identidad suelta.
    await admin.auth.admin.deleteUser(userId);
    fail(rpcError.message);
  }

  await admin.from("audit_log").insert({
    hotel_id: hotelId,
    actor_user_id: session.user.id,
    action: "staff.user_created",
    entity: "user",
    entity_id: userId,
    detail: { role_code: roleCode },
  });

  revalidatePath("/admin");
  ok("Usuario creado");
}

const resetPasswordSchema = z.object({
  userId: z.uuid("Usuario inválido."),
  password: passwordSchema,
});

/** Cambio de contraseña por el admin global (no requiere la contraseña anterior). */
export async function resetStaffPassword(formData: FormData) {
  const session = await requirePlatformAdmin();

  const parsed = resetPasswordSchema.safeParse({
    userId: formData.get("userId"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    fail(parsed.error.issues[0]?.message ?? "Datos inválidos.");
  }

  const confirm = String(formData.get("passwordConfirm") ?? "");
  if (parsed.data.password !== confirm) fail("Las contraseñas no coinciden.");

  const admin = createAdminClient();

  const { data, error } = await admin.auth.admin.updateUserById(
    parsed.data.userId,
    { password: parsed.data.password },
  );

  if (error || !data.user) {
    fail(`No se pudo cambiar la contraseña: ${error?.message ?? "error desconocido"}`);
  }

  await admin.from("audit_log").insert({
    hotel_id: null,
    actor_user_id: session.user.id,
    action: "staff.password_reset",
    entity: "user",
    entity_id: parsed.data.userId,
    detail: {},
  });

  revalidatePath("/admin");
  ok("Contraseña actualizada");
}

const setMembershipStatusSchema = z.object({
  membershipId: z.uuid("Membresía inválida."),
  status: z.enum(["active", "disabled"]),
});

export async function setStaffStatus(formData: FormData) {
  await requirePlatformAdmin();

  const parsed = setMembershipStatusSchema.safeParse({
    membershipId: formData.get("membershipId"),
    status: formData.get("status"),
  });

  if (!parsed.success) fail("Datos inválidos.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_staff_membership", {
    p_membership_id: parsed.data.membershipId,
    p_status: parsed.data.status,
  });

  if (error) fail(error.message);

  revalidatePath("/admin");
  ok(parsed.data.status === "active" ? "Acceso reactivado" : "Acceso desactivado");
}

const setMembershipRoleSchema = z.object({
  membershipId: z.uuid("Membresía inválida."),
  roleCode: z.string().trim().min(1, "Elegí un rol.").max(40),
});

export async function setStaffRole(formData: FormData) {
  await requirePlatformAdmin();

  const parsed = setMembershipRoleSchema.safeParse({
    membershipId: formData.get("membershipId"),
    roleCode: formData.get("roleCode"),
  });

  if (!parsed.success) fail(parsed.error.issues[0]?.message ?? "Datos inválidos.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_staff_membership", {
    p_membership_id: parsed.data.membershipId,
    p_role_code: parsed.data.roleCode,
  });

  if (error) fail(error.message);

  revalidatePath("/admin");
  ok("Rol actualizado");
}

/** Baja definitiva de una cuenta por el admin global (no la suya, no la de otro admin global). */
export async function deleteStaffUser(userId: string) {
  const session = await requirePlatformAdmin();

  if (userId === session.user.id) {
    fail("No podés eliminar tu propia cuenta.");
  }

  const admin = createAdminClient();

  const { data: profile } = await admin
    .from("profiles")
    .select("is_platform_admin")
    .eq("id", userId)
    .maybeSingle();

  if (profile?.is_platform_admin) {
    fail("No se puede eliminar una cuenta de administrador global.");
  }

  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) fail(error.message);

  await admin.from("audit_log").insert({
    hotel_id: null,
    actor_user_id: session.user.id,
    action: "staff.user_deleted",
    entity: "user",
    entity_id: userId,
    detail: {},
  });

  revalidatePath("/admin");
  ok("Usuario eliminado");
}
