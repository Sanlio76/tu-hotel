"use server";

import { captureException } from "@sentry/cloudflare";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requirePlatformAdminSession } from "@/lib/auth/session";
import { isAppError } from "@/lib/errors";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

function fail(message: string): never {
  redirect(`/admin/usuarios?error=${encodeURIComponent(message)}`);
}

function ok(message: string): never {
  redirect(`/admin/usuarios?ok=${encodeURIComponent(message)}`);
}

/** Envía un error controlado a Sentry para verificar que llegan las alertas. */
export async function sendTestSentryError() {
  await requirePlatformAdminSession();

  const eventId = captureException(
    new Error("Error de prueba de Sentry desde el panel de administración"),
  );
  ok(
    `Error de prueba enviado a Sentry${eventId ? ` (evento ${eventId})` : ""}. Revisá el panel de Sentry en unos segundos.`,
  );
}

export async function createHotel(formData: FormData) {
  await requirePlatformAdminSession();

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
  await requirePlatformAdminSession();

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
  const session = await requirePlatformAdminSession();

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
  const session = await requirePlatformAdminSession();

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
  await requirePlatformAdminSession();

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
  await requirePlatformAdminSession();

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

/** Asigna varios roles a una membresía (multi-rol, admin global). */
export async function setStaffRoles(formData: FormData) {
  await requirePlatformAdminSession();

  const membershipId = String(formData.get("membershipId") ?? "");
  const roleCodes = formData.getAll("roleCodes").map(String);
  if (!membershipId || roleCodes.length === 0) {
    fail("Elegí al menos un rol.");
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_membership_roles", {
    p_membership_id: membershipId,
    p_role_codes: roleCodes,
  });
  if (error) fail(error.message);

  revalidatePath("/admin/usuarios");
  ok("Roles actualizados");
}

/** Baja definitiva de una cuenta por el admin global (no la suya, no la de otro admin global). */
export async function deleteStaffUser(userId: string) {
  const session = await requirePlatformAdminSession();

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

function failHotel(hotelId: string, message: string): never {
  redirect(
    `/admin/hoteles/${hotelId}?tab=general&error=${encodeURIComponent(message)}`,
  );
}

/** Suspender/reactivar un hotel desde su detalle (admin global). */
export async function setHotelStatusFromPlatform(formData: FormData) {
  await requirePlatformAdminSession();

  const hotelId = String(formData.get("hotelId") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!hotelId || !["active", "suspended"].includes(status)) {
    failHotel(hotelId, "Datos inválidos.");
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_hotel_status", {
    p_hotel_id: hotelId,
    p_status: status,
  });
  if (error) failHotel(hotelId, error.message);

  revalidatePath(`/admin/hoteles/${hotelId}`);
  revalidatePath("/admin/hoteles");
  redirect(
    `/admin/hoteles/${hotelId}?tab=general&ok=${encodeURIComponent("Estado actualizado")}`,
  );
}

/** Activa/desactiva los módulos del panel de un hotel (admin global). */
export async function setHotelModules(formData: FormData) {
  await requirePlatformAdminSession();

  const hotelId = String(formData.get("hotelId") ?? "");
  const modules = formData.getAll("modules").map(String);
  if (!hotelId) fail("Hotel inválido.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_hotel_modules", {
    p_hotel_id: hotelId,
    p_modules: modules,
  });
  if (error) failHotel(hotelId, error.message);

  revalidatePath(`/admin/hoteles/${hotelId}`);
  redirect(
    `/admin/hoteles/${hotelId}?tab=modulos&ok=${encodeURIComponent("Módulos actualizados")}`,
  );
}

const createHotelAdminSchema = z.object({
  name: z.string().trim().min(2, "El nombre debe tener al menos 2 caracteres.").max(120),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9-]{1,62}$/, "El slug solo puede tener letras, números y guiones."),
  adminFullName: z.string().trim().min(2, "Indicá el nombre del administrador.").max(120),
  adminEmail: z.email("El email del administrador no es válido.").transform((v) => v.toLowerCase()),
  adminPassword: passwordSchema,
});

/** Alta de hotel con su primer administrador (admin global). */
export async function createHotelWithAdmin(formData: FormData) {
  const session = await requirePlatformAdminSession();

  const parsed = createHotelAdminSchema.safeParse({
    name: formData.get("name"),
    slug: formData.get("slug"),
    adminFullName: formData.get("adminFullName"),
    adminEmail: formData.get("adminEmail"),
    adminPassword: formData.get("password"),
  });
  if (!parsed.success) {
    fail(parsed.error.issues[0]?.message ?? "Datos inválidos.");
  }
  const { name, slug, adminFullName, adminEmail, adminPassword } = parsed.data;
  if (adminPassword !== String(formData.get("passwordConfirm") ?? "")) {
    fail("Las contraseñas no coinciden.");
  }

  const admin = createAdminClient();
  const supabase = await createClient();

  const { data: created, error: createError } = await supabase.rpc("create_hotel", {
    p_slug: slug,
    p_name: name,
  });
  if (createError || !created) {
    fail(createError?.message ?? "No se pudo crear el hotel.");
  }
  const hotelId = created as string;

  const { data: userData, error: userError } = await admin.auth.admin.createUser({
    email: adminEmail,
    password: adminPassword,
    email_confirm: true,
  });
  if (userError || !userData.user) {
    fail(
      `El hotel se creó, pero no se pudo crear el administrador: ${friendlyAuthError(userError?.message ?? "error desconocido")}`,
    );
  }

  const { error: rpcError } = await supabase.rpc("admin_upsert_staff_membership", {
    p_user_id: userData.user.id,
    p_hotel_id: hotelId,
    p_role_code: "hotel_admin",
    p_full_name: adminFullName,
  });
  if (rpcError) {
    await admin.auth.admin.deleteUser(userData.user.id);
    fail(`El hotel se creó, pero falló la asignación del administrador: ${rpcError.message}`);
  }

  await admin.from("audit_log").insert({
    hotel_id: hotelId,
    actor_user_id: session.user.id,
    action: "staff.user_created",
    entity: "user",
    entity_id: userData.user.id,
    detail: { role_code: "hotel_admin", via: "new_hotel" },
  });

  revalidatePath("/admin/hoteles");
  revalidatePath("/admin");
  redirect(`/admin/hoteles/${hotelId}?tab=general&ok=${encodeURIComponent("Hotel creado")}`);
}

/** Ciudad normalizada del hotel para la agenda (admin global). */
export async function setHotelCity(formData: FormData) {
  await requirePlatformAdminSession();
  const hotelId = String(formData.get("hotelId") ?? "");
  const city = String(formData.get("city") ?? "");
  if (!hotelId) fail("Hotel inválido.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_hotel_city", {
    p_hotel_id: hotelId,
    p_city: city,
  });
  if (error) failHotel(hotelId, error.message);

  revalidatePath(`/admin/hoteles/${hotelId}`);
  redirect(
    `/admin/hoteles/${hotelId}?tab=general&ok=${encodeURIComponent("Ciudad actualizada")}`,
  );
}

function failAgenda(message: string): never {
  redirect(`/admin/agenda?error=${encodeURIComponent(message)}`);
}

function okAgenda(message: string): never {
  redirect(`/admin/agenda?ok=${encodeURIComponent(message)}`);
}

/** Alta/edición de organizador de agenda (admin global). */
export async function upsertAgendaOrganizer(formData: FormData) {
  await requirePlatformAdminSession();
  const id = String(formData.get("organizerId") ?? "") || null;

  const supabase = await createClient();
  const { error } = await supabase.rpc("upsert_agenda_organizer", {
    p_id: id,
    p_name: String(formData.get("name") ?? "").trim(),
    p_kind: String(formData.get("kind") ?? ""),
    p_city: String(formData.get("city") ?? "").trim(),
    p_contact_name: String(formData.get("contactName") ?? "").trim() || null,
    p_contact_email: String(formData.get("contactEmail") ?? "").trim() || null,
    p_contact_phone: String(formData.get("contactPhone") ?? "").trim() || null,
    p_status: String(formData.get("status") ?? "pending"),
  });
  if (error) failAgenda(error.message);

  revalidatePath("/admin/agenda");
  okAgenda("Organizador guardado");
}

/**
 * Crea un usuario editor y lo asigna a un organizador (solo admin global).
 * Sin Resend todavía: contraseña temporal como el alta de usuarios actual.
 */
export async function createAgendaEditor(formData: FormData) {
  await requirePlatformAdminSession();

  const fullName = String(formData.get("fullName") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const organizerId = String(formData.get("organizerId") ?? "");
  const password = String(formData.get("password") ?? "");
  if (!fullName || !email || !organizerId) {
    failAgenda("Completá nombre, email y organizador.");
  }
  if (password.length < 12) {
    failAgenda("La contraseña temporal debe tener al menos 12 caracteres.");
  }

  const admin = createAdminClient();
  const { data: listData } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  let user = listData?.users.find((u) => u.email?.toLowerCase() === email);
  if (!user) {
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (createError || !created.user) {
      failAgenda(friendlyAuthError(createError?.message ?? "error desconocido"));
    }
    user = created.user;
  }

  const { error: profileError } = await admin.from("profiles").upsert({
    id: user.id,
    full_name: fullName,
    is_platform_admin: false,
  });
  if (profileError) failAgenda(profileError.message);

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_agenda_editor", {
    p_user_id: user.id,
    p_organizer_id: organizerId,
    p_active: true,
  });
  if (error) failAgenda(error.message);

  revalidatePath("/admin/agenda");
  okAgenda("Editor creado y asignado");
}

/** Activa/desactiva un editor (la RPC re-verifica admin global). */
export async function setAgendaEditorActive(formData: FormData) {
  await requirePlatformAdminSession();
  const userId = String(formData.get("userId") ?? "");
  const organizerId = String(formData.get("organizerId") ?? "");
  const active = String(formData.get("active") ?? "") === "true";
  if (!userId || !organizerId) failAgenda("Editor inválido.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_agenda_editor", {
    p_user_id: userId,
    p_organizer_id: organizerId,
    p_active: active,
  });
  if (error) failAgenda(error.message);

  revalidatePath("/admin/agenda");
  okAgenda(active ? "Editor activado" : "Editor desactivado");
}

/** Quita el rol de editor de agenda (admin global). */
export async function removeAgendaEditor(formData: FormData) {
  await requirePlatformAdminSession();
  const userId = String(formData.get("userId") ?? "");
  if (!userId) failAgenda("Editor inválido.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_agenda_editor", { p_user_id: userId });
  if (error) failAgenda(error.message);

  revalidatePath("/admin/agenda");
  okAgenda("Editor quitado");
}

export async function approveAgendaEvent(formData: FormData) {
  await requirePlatformAdminSession();
  const eventId = String(formData.get("eventId") ?? "");
  if (!eventId) failAgenda("Evento inválido.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("approve_agenda_event", { p_event_id: eventId });
  if (error) failAgenda(error.message);

  revalidatePath("/admin/agenda");
  okAgenda("Evento aprobado (pendiente de pago)");
}

export async function rejectAgendaEvent(formData: FormData) {
  await requirePlatformAdminSession();
  const eventId = String(formData.get("eventId") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!eventId) failAgenda("Evento inválido.");
  if (reason.length < 2) failAgenda("Indicá el motivo del rechazo.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("reject_agenda_event", {
    p_event_id: eventId,
    p_reason: reason,
  });
  if (error) failAgenda(error.message);

  revalidatePath("/admin/agenda");
  okAgenda("Evento rechazado con motivo");
}

export async function archiveAgendaEventAdmin(formData: FormData) {
  await requirePlatformAdminSession();
  const eventId = String(formData.get("eventId") ?? "");
  if (!eventId) failAgenda("Evento inválido.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("archive_agenda_event", { p_event_id: eventId });
  if (error) failAgenda(error.message);

  revalidatePath("/admin/agenda");
  okAgenda("Evento archivado");
}

/** Precios de agenda en pesos (se guardan en centavos; solo versión nueva). */
export async function setAgendaPricingAdmin(formData: FormData) {
  await requirePlatformAdminSession();
  const publicationPesos = Number(String(formData.get("publicationPesos") ?? "").replace(",", "."));
  const featuredPesos = Number(String(formData.get("featuredDayPesos") ?? "").replace(",", "."));
  if (!Number.isFinite(publicationPesos) || publicationPesos < 0 || !Number.isFinite(featuredPesos) || featuredPesos < 0) {
    redirect(`/admin/agenda/pagos?error=${encodeURIComponent("Montos inválidos.")}`);
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_agenda_pricing", {
    p_publication_cents: Math.round(publicationPesos * 100),
    p_featured_day_cents: Math.round(featuredPesos * 100),
  });
  if (error) {
    redirect(`/admin/agenda/pagos?error=${encodeURIComponent(error.message)}`);
  }

  revalidatePath("/admin/agenda/pagos");
  redirect(`/admin/agenda/pagos?ok=${encodeURIComponent("Precios actualizados")}`);
}

/** Carga el N° de factura externa de una orden (la plataforma no factura). */
export async function setAgendaOrderInvoiceAdmin(formData: FormData) {
  await requirePlatformAdminSession();
  const orderId = String(formData.get("orderId") ?? "");
  const invoiceNumber = String(formData.get("invoiceNumber") ?? "").trim();
  if (!orderId) {
    redirect(`/admin/agenda/pagos?error=${encodeURIComponent("Orden inválida.")}`);
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_agenda_order_invoice", {
    p_order_id: orderId,
    p_invoice_number: invoiceNumber || null,
  });
  if (error) {
    redirect(`/admin/agenda/pagos?error=${encodeURIComponent(error.message)}`);
  }

  revalidatePath("/admin/agenda/pagos");
  redirect(`/admin/agenda/pagos?ok=${encodeURIComponent("Factura registrada")}`);
}

export async function publishAgendaEventAdmin(formData: FormData) {
  await requirePlatformAdminSession();
  const eventId = String(formData.get("eventId") ?? "");
  if (!eventId) failAgenda("Evento inválido.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("publish_agenda_event", { p_event_id: eventId });
  if (error) failAgenda(error.message);

  revalidatePath("/admin/agenda");
  okAgenda("Evento publicado");
}
