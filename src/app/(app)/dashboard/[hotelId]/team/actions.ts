"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requirePermission, requireSession } from "@/lib/auth/session";
import { MUST_CHANGE_PASSWORD_KEY } from "@/lib/auth/temp-password";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

function fail(hotelId: string, message: string): never {
  redirect(
    `/dashboard/${hotelId}/team?error=${encodeURIComponent(message)}`,
  );
}

function ok(hotelId: string, message: string): never {
  redirect(`/dashboard/${hotelId}/team?ok=${encodeURIComponent(message)}`);
}

const passwordSchema = z
  .string()
  .min(12, "La contraseña debe tener al menos 12 caracteres.")
  .max(72, "La contraseña no puede superar 72 caracteres.");

const createMemberSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "El nombre debe tener al menos 2 caracteres.")
    .max(120, "El nombre no puede superar 120 caracteres."),
  email: z.email("El email no es válido.").transform((value) => value.toLowerCase()),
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

/**
 * Alta de usuario desde el equipo del hotel. El hotel SIEMPRE es el de la ruta:
 * el formulario no puede elegir otro. La base re-verifica staff.manage.
 */
export async function createTeamMember(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  const hotelAccess = await requirePermission(hotelId, "staff", "manage");
  const session = await requireSession();

  const roleCodes = formData
    .getAll("roleCodes")
    .map(String)
    .map((c) => c.trim())
    .filter((c) => c.length >= 1 && c.length <= 40);
  const uniqueRoleCodes = [...new Set(roleCodes)];

  // El rol Administrador del hotel solo lo asigna un Administrador del hotel.
  if (
    uniqueRoleCodes.includes("hotel_admin") &&
    !session.user.isPlatformAdmin &&
    !hotelAccess.roles.some((r) => r.code === "hotel_admin")
  ) {
    fail(
      hotelId,
      "Solo un administrador del hotel puede asignar el rol Administrador del hotel.",
    );
  }

  const parsed = createMemberSchema.safeParse({
    fullName: formData.get("fullName"),
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    fail(hotelId, parsed.error.issues[0]?.message ?? "Datos inválidos.");
  }
  if (uniqueRoleCodes.length === 0) {
    fail(hotelId, "Elegí al menos un rol para el usuario.");
  }

  const { fullName, email, password } = parsed.data;
  const roleCode = uniqueRoleCodes[0];
  const confirm = String(formData.get("passwordConfirm") ?? "");

  if (password !== confirm) fail(hotelId, "Las contraseñas no coinciden.");

  const admin = createAdminClient();
  const supabase = await createClient();

  // La contraseña la eligió otra persona: se cambia en el primer ingreso (D-198).
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { [MUST_CHANGE_PASSWORD_KEY]: true },
  });

  if (error || !data.user) {
    fail(hotelId, friendlyAuthError(error?.message ?? "error desconocido"));
  }

  const userId = data.user.id;

  const { error: rpcError } = await supabase.rpc(
    "hotel_upsert_staff_membership",
    {
      p_hotel_id: hotelId,
      p_user_id: userId,
      p_role_code: roleCode,
      p_full_name: fullName,
    },
  );

  if (rpcError) {
    // Compensación: si no se pudo asignar el hotel/rol, no dejamos la identidad suelta.
    await admin.auth.admin.deleteUser(userId);
    fail(hotelId, rpcError.message);
  }

  if (uniqueRoleCodes.length > 1) {
    const { data: membership } = await supabase
      .from("memberships")
      .select("id")
      .eq("hotel_id", hotelId)
      .eq("user_id", userId)
      .maybeSingle();
    const { error: rolesError } = membership
      ? await supabase.rpc("set_membership_roles", {
          p_membership_id: membership.id,
          p_role_codes: uniqueRoleCodes,
        })
      : { error: { message: "No se encontró la membresía creada." } };
    if (rolesError) {
      await admin.auth.admin.deleteUser(userId);
      fail(hotelId, rolesError.message);
    }
  }

  await admin.from("audit_log").insert({
    hotel_id: hotelId,
    actor_user_id: session.user.id,
    action: "staff.user_created",
    entity: "user",
    entity_id: userId,
    detail: { role_code: roleCode, role_codes: uniqueRoleCodes, scope: "hotel" },
  });

  revalidatePath(`/dashboard/${hotelId}/team`);
  ok(hotelId, "Usuario creado");
}

const resetPasswordSchema = z.object({
  userId: z.uuid("Usuario inválido."),
  password: passwordSchema,
});

/** Restablece la contraseña de un miembro del propio hotel. */
export async function resetMemberPassword(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "staff", "manage");
  const session = await requireSession();

  const parsed = resetPasswordSchema.safeParse({
    userId: formData.get("userId"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    fail(hotelId, parsed.error.issues[0]?.message ?? "Datos inválidos.");
  }

  const confirm = String(formData.get("passwordConfirm") ?? "");
  if (parsed.data.password !== confirm) {
    fail(hotelId, "Las contraseñas no coinciden.");
  }

  const supabase = await createClient();

  // La base valida que el objetivo sea miembro de este hotel y no sea admin global.
  const { error: guardError } = await supabase.rpc(
    "assert_hotel_staff_target",
    {
      p_hotel_id: hotelId,
      p_user_id: parsed.data.userId,
    },
  );

  if (guardError) fail(hotelId, guardError.message);

  const admin = createAdminClient();
  // Reinicio: la persona elige una propia al entrar (D-198).
  const { data: target } = await admin.auth.admin.getUserById(parsed.data.userId);
  const { data, error } = await admin.auth.admin.updateUserById(
    parsed.data.userId,
    {
      password: parsed.data.password,
      app_metadata: { ...(target.user?.app_metadata ?? {}), [MUST_CHANGE_PASSWORD_KEY]: true },
    },
  );

  if (error || !data.user) {
    fail(
      hotelId,
      `No se pudo cambiar la contraseña: ${error?.message ?? "error desconocido"}`,
    );
  }

  await admin.from("audit_log").insert({
    hotel_id: hotelId,
    actor_user_id: session.user.id,
    action: "staff.password_reset",
    entity: "user",
    entity_id: parsed.data.userId,
    detail: { scope: "hotel", must_change_password: true },
  });

  revalidatePath(`/dashboard/${hotelId}/team`);
  ok(hotelId, "Contraseña actualizada: la va a tener que cambiar al entrar");
}

const membershipSchema = z.object({
  membershipId: z.uuid("Membresía inválida."),
  status: z.enum(["active", "disabled"]).nullable(),
  roleCode: z.string().trim().min(1).max(40).nullable(),
});

async function updateMembership(
  hotelId: string,
  formData: FormData,
): Promise<{ status: "active" | "disabled" | null; roleCode: string | null }> {
  const hotelAccess = await requirePermission(hotelId, "staff", "manage");

  const parsed = membershipSchema.safeParse({
    membershipId: formData.get("membershipId"),
    status: formData.get("status") || null,
    roleCode: formData.get("roleCode") || null,
  });

  if (!parsed.success) fail(hotelId, "Datos inválidos.");

  const { membershipId, status, roleCode } = parsed.data;
  if (!status && !roleCode) fail(hotelId, "Datos inválidos.");

  if (roleCode === "hotel_admin") {
    const session = await requireSession();
    if (
      !session.user.isPlatformAdmin &&
      !hotelAccess.roles.some((r) => r.code === "hotel_admin")
    ) {
      fail(
        hotelId,
        "Solo un administrador del hotel puede asignar el rol Administrador del hotel.",
      );
    }
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("hotel_set_staff_membership", {
    p_hotel_id: hotelId,
    p_membership_id: membershipId,
    p_status: status,
    p_role_code: roleCode,
  });

  if (error) fail(hotelId, error.message);

  revalidatePath(`/dashboard/${hotelId}/team`);
  return { status, roleCode };
}

/** Activa o desactiva el acceso de un miembro del propio hotel. */
export async function setMemberStatus(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  const { status } = await updateMembership(hotelId, formData);
  ok(hotelId, status === "active" ? "Acceso reactivado" : "Acceso desactivado");
}

/** Cambia el rol de un miembro del propio hotel. */
export async function setMemberRole(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await updateMembership(hotelId, formData);
  ok(hotelId, "Rol actualizado");
}

/** Asigna varios roles a un miembro del propio hotel (multi-rol). */
export async function setMemberRoles(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "staff", "manage");

  const membershipId = String(formData.get("membershipId") ?? "");
  const roleCodes = formData.getAll("roleCodes").map(String);
  if (!membershipId || roleCodes.length === 0) {
    fail(hotelId, "Elegí al menos un rol.");
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_membership_roles", {
    p_membership_id: membershipId,
    p_role_codes: roleCodes,
  });
  if (error) fail(hotelId, error.message);

  revalidatePath(`/dashboard/${hotelId}/team`);
  ok(hotelId, "Roles actualizados");
}

/** Restringe (o libera) los puntos de venta donde puede vender un miembro. */
export async function setMemberPosPoints(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "staff", "manage");

  const membershipId = String(formData.get("membershipId") ?? "");
  const mode = String(formData.get("mode") ?? "");
  const pointIds = formData.getAll("pointIds").map(String);
  if (!membershipId || (mode !== "all" && mode !== "restricted")) {
    fail(hotelId, "Datos inválidos.");
  }
  const restricted = mode === "restricted";
  if (restricted && pointIds.length === 0) {
    fail(hotelId, "Elegí al menos un punto de venta (o volvé a «Todos»).");
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_membership_pos_points", {
    p_membership_id: membershipId,
    p_restricted: restricted,
    p_point_ids: pointIds,
  });
  if (error) fail(hotelId, error.message);

  revalidatePath(`/dashboard/${hotelId}/team`);
  ok(hotelId, "Puntos de venta actualizados");
}

/**
 * Elimina a un miembro del propio hotel. Si el usuario queda sin membresías,
 * borra también la identidad (Admin API). La base re-verifica el permiso y
 * bloquea la auto-eliminación y las cuentas de admin global.
 */
export async function deleteTeamMember(hotelId: string, userId: string) {
  await requirePermission(hotelId, "staff", "manage");
  const session = await requireSession();

  const supabase = await createClient();
  const { data: isLast, error } = await supabase.rpc(
    "hotel_remove_staff_membership",
    {
      p_hotel_id: hotelId,
      p_user_id: userId,
    },
  );

  if (error) fail(hotelId, error.message);

  if (isLast === true) {
    const admin = createAdminClient();
    const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
    if (deleteError) {
      // La membresía ya se quitó: la cuenta queda sin acceso. Lo registramos.
      await admin.from("audit_log").insert({
        hotel_id: hotelId,
        actor_user_id: session.user.id,
        action: "staff.user_deleted_error",
        entity: "user",
        entity_id: userId,
        detail: { message: deleteError.message },
      });
      fail(hotelId, "Se quitó del hotel, pero no se pudo borrar la cuenta: " + deleteError.message);
    }
    await admin.from("audit_log").insert({
      hotel_id: hotelId,
      actor_user_id: session.user.id,
      action: "staff.user_deleted",
      entity: "user",
      entity_id: userId,
      detail: {},
    });
  }

  revalidatePath(`/dashboard/${hotelId}/team`);
  ok(hotelId, "Usuario eliminado");
}
