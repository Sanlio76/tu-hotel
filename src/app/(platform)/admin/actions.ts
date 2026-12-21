"use server";

import { captureException } from "@sentry/cloudflare";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { mfaEnforcementEnabled } from "@/lib/auth/mfa-policy";
import { getMfaState, requirePlatformAdminSession } from "@/lib/auth/session";
import { generateTempPassword, MUST_CHANGE_PASSWORD_KEY } from "@/lib/auth/temp-password";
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

  // La contraseña la eligió otra persona: se cambia en el primer ingreso (D-198).
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { [MUST_CHANGE_PASSWORD_KEY]: true },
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
    fail(`No se pudo cambiar la contraseña: ${error?.message ?? "error desconocido"}`);
  }

  await admin.from("audit_log").insert({
    hotel_id: null,
    actor_user_id: session.user.id,
    action: "staff.password_reset",
    entity: "user",
    entity_id: parsed.data.userId,
    detail: { must_change_password: true },
  });

  revalidatePath("/admin");
  ok("Contraseña actualizada: la va a tener que cambiar al entrar");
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

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v));

const createHotelOwnerSchema = z.object({
  name: z.string().trim().min(2, "El nombre debe tener al menos 2 caracteres.").max(120),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9-]{1,62}$/, "El slug solo puede tener letras, números y guiones."),
  city: z.string().trim().min(2, "Indicá la ciudad.").max(60),
  address: z.string().trim().min(3, "Indicá la dirección.").max(300),
  latitude: optionalText(20),
  longitude: optionalText(20),
  contactEmail: z.email("El email de contacto no es válido.").transform((v) => v.toLowerCase()),
  contactPhone: optionalText(40),
  contactWhatsapp: optionalText(40),
  adminFullName: z.string().trim().min(2, "Indicá el nombre del dueño.").max(120),
  adminEmail: z.email("El email del dueño no es válido.").transform((v) => v.toLowerCase()),
});

export type CreateHotelState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | {
      status: "created";
      hotelId: string;
      hotelName: string;
      ownerEmail: string;
      /** Se muestra una sola vez en pantalla; no se guarda ni viaja por la URL. */
      tempPassword: string;
      warning: string | null;
    };

function coordinate(raw: string | null, min: number, max: number): number | null {
  if (!raw) return null;
  const value = Number(raw.replace(",", "."));
  return Number.isFinite(value) && value >= min && value <= max ? value : null;
}

/**
 * Alta de hotel con ubicación, contacto y dueño (D-191). La contraseña del
 * dueño es temporal: se genera acá, se muestra una sola vez y el dueño la tiene
 * que cambiar al entrar. El hotel queda marcado para el asistente de primer
 * ingreso.
 */
export async function createHotelWithOwner(
  _prev: CreateHotelState,
  formData: FormData,
): Promise<CreateHotelState> {
  const session = await requirePlatformAdminSession();

  const field = (name: string) => String(formData.get(name) ?? "");
  const parsed = createHotelOwnerSchema.safeParse({
    name: field("name"),
    slug: field("slug"),
    city: field("city"),
    address: field("address"),
    latitude: field("latitude"),
    longitude: field("longitude"),
    contactEmail: field("contactEmail"),
    contactPhone: field("contactPhone"),
    contactWhatsapp: field("contactWhatsapp"),
    adminFullName: field("adminFullName"),
    adminEmail: field("adminEmail"),
  });
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  }
  const data = parsed.data;

  let latitude = coordinate(data.latitude, -90, 90);
  let longitude = coordinate(data.longitude, -180, 180);
  if ((data.latitude || data.longitude) && (latitude === null || longitude === null)) {
    return { status: "error", message: "Las coordenadas del mapa no son válidas." };
  }

  const admin = createAdminClient();
  const supabase = await createClient();

  const { data: created, error: createError } = await supabase.rpc("create_hotel", {
    p_slug: data.slug,
    p_name: data.name,
  });
  if (createError || !created) {
    return { status: "error", message: createError?.message ?? "No se pudo crear el hotel." };
  }
  const hotelId = created as string;

  // Mapa: si no se cargaron coordenadas, se buscan a partir de la dirección.
  let warning: string | null = null;
  if (latitude === null) {
    const { geocodeAddress } = await import("@/lib/geocode");
    const coords = await geocodeAddress(`${data.address}, ${data.city}`);
    if (coords) {
      latitude = coords.lat;
      longitude = coords.lng;
    } else {
      warning = "No se encontró la dirección en el mapa: cargá las coordenadas desde el detalle del hotel.";
    }
  }

  const { error: profileError } = await supabase.rpc("platform_set_hotel_profile", {
    p_hotel_id: hotelId,
    p_city: data.city,
    p_address: data.address,
    p_latitude: latitude,
    p_longitude: longitude,
    p_email: data.contactEmail,
    p_phone: data.contactPhone,
    p_whatsapp: data.contactWhatsapp,
    p_require_onboarding: true,
  });
  if (profileError) {
    return {
      status: "error",
      message: `El hotel se creó, pero no se guardó su ubicación y contacto: ${profileError.message}`,
    };
  }

  const tempPassword = generateTempPassword();
  const { data: userData, error: userError } = await admin.auth.admin.createUser({
    email: data.adminEmail,
    password: tempPassword,
    email_confirm: true,
    app_metadata: { [MUST_CHANGE_PASSWORD_KEY]: true },
  });
  if (userError || !userData.user) {
    return {
      status: "error",
      message: `El hotel se creó, pero no se pudo crear el dueño: ${friendlyAuthError(userError?.message ?? "error desconocido")}`,
    };
  }

  const { error: rpcError } = await supabase.rpc("admin_upsert_staff_membership", {
    p_user_id: userData.user.id,
    p_hotel_id: hotelId,
    p_role_code: "hotel_admin",
    p_full_name: data.adminFullName,
  });
  if (rpcError) {
    await admin.auth.admin.deleteUser(userData.user.id);
    return {
      status: "error",
      message: `El hotel se creó, pero falló la asignación del dueño: ${rpcError.message}`,
    };
  }

  await admin.from("audit_log").insert({
    hotel_id: hotelId,
    actor_user_id: session.user.id,
    action: "staff.user_created",
    entity: "user",
    entity_id: userData.user.id,
    detail: { role_code: "hotel_admin", via: "new_hotel", temporary_password: true },
  });

  revalidatePath("/admin/hoteles");
  revalidatePath("/admin");
  return {
    status: "created",
    hotelId,
    hotelName: data.name,
    ownerEmail: data.adminEmail,
    tempPassword,
    warning,
  };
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
      // Contraseña temporal: el editor elige una propia al entrar (D-198).
      app_metadata: { [MUST_CHANGE_PASSWORD_KEY]: true },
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

function agendaFailTo(message: string, eventId?: string): never {
  const base = eventId ? `/admin/agenda/${eventId}` : "/admin/agenda";
  redirect(`${base}?error=${encodeURIComponent(message)}`);
}

function agendaSocial(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of [
    "instagram",
    "facebook",
    "tiktok",
    "youtube",
    "spotify",
    "web",
    "whatsapp",
  ]) {
    const value = String(formData.get(`social_${key}`) ?? "").trim();
    if (value) out[key] = value;
  }
  for (const n of [1, 2, 3]) {
    const url = String(formData.get(`social_other_${n}`) ?? "").trim();
    if (!url) continue;
    out[`other_${n}`] = url;
    const label = String(formData.get(`social_other_${n}_label`) ?? "").trim();
    if (label) out[`other_${n}_label`] = label;
  }
  return out;
}

/** Contactos + video + geocodificación al guardar (admin). Devuelve mensaje de error o null. */
async function applyAdminContactsVideoGeocode(
  supabase: Awaited<ReturnType<typeof createClient>>,
  eventId: string,
  formData: FormData,
  venueName: string,
): Promise<string | null> {
  const { error: contactsError } = await supabase.rpc(
    "update_agenda_event_contacts",
    {
      p_event_id: eventId,
      p_contact_name: String(formData.get("contactName") ?? "").trim() || null,
      p_contact_whatsapp: String(formData.get("contactWhatsapp") ?? "").trim() || null,
      p_contact_phone: String(formData.get("contactPhone") ?? "").trim() || null,
      p_contact_email: String(formData.get("contactEmail") ?? "").trim() || null,
      p_show_whatsapp: formData.get("showWhatsapp") === "on",
      p_show_phone: formData.get("showPhone") === "on",
      p_show_email: formData.get("showEmail") === "on",
    },
  );
  if (contactsError) return contactsError.message;

  const { error: videoError } = await supabase.rpc("set_agenda_event_video", {
    p_event_id: eventId,
    p_video_url: String(formData.get("videoUrl") ?? "").trim() || null,
  });
  if (videoError) return videoError.message;

  const addressNow = String(formData.get("address") ?? "").trim();
  const initialAddress = String(formData.get("initialAddress") ?? "").trim();
  const hasCoords =
    String(formData.get("initialLatitude") ?? "").trim() !== "" &&
    String(formData.get("initialLongitude") ?? "").trim() !== "";
  if (addressNow && (!hasCoords || addressNow !== initialAddress)) {
    const { geocodeAddress } = await import("@/lib/geocode");
    const coords = await geocodeAddress(
      [venueName, addressNow].filter(Boolean).join(", "),
    );
    if (coords) {
      await supabase.rpc("set_agenda_event_coords", {
        p_event_id: eventId,
        p_latitude: coords.lat,
        p_longitude: coords.lng,
      });
    }
  }
  return null;
}

function agendaCore(formData: FormData) {
  const num = (name: string) => {
    const raw = String(formData.get(name) ?? "").trim().replace(",", ".");
    if (!raw) return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  };
  return {
    p_title: String(formData.get("title") ?? "").trim(),
    p_summary: String(formData.get("summary") ?? "").trim(),
    p_description: String(formData.get("description") ?? "").trim(),
    p_category: String(formData.get("category") ?? "otro").trim() || "otro",
    p_venue_name: String(formData.get("venueName") ?? "").trim(),
    p_address: String(formData.get("address") ?? "").trim() || null,
    p_latitude: num("latitude"),
    p_longitude: num("longitude"),
    p_is_free: formData.get("isFree") === "on",
    p_price_text: String(formData.get("priceText") ?? "").trim() || null,
    p_title_en: String(formData.get("titleEn") ?? "").trim() || null,
    p_summary_en: String(formData.get("summaryEn") ?? "").trim() || null,
    p_description_en: String(formData.get("descriptionEn") ?? "").trim() || null,
  };
}

/**
 * Carga asistida desde el admin global: crea el evento en borrador para el
 * organizador elegido (+ primera fecha) y abre su detalle para seguir
 * editando/fotos/publicar. El portal del editor sigue siendo la vía normal.
 */
export async function createAgendaEventAdmin(formData: FormData) {
  await requirePlatformAdminSession();
  const organizerId = String(formData.get("organizerId") ?? "");
  const startsList = formData.getAll("occStarts").map(String).filter(Boolean);
  const endsList = formData.getAll("occEnds").map(String);
  const notesList = formData.getAll("occNotes").map(String);
  // Compatibilidad con la carga simple anterior (startsAt/endsAt únicos).
  if (startsList.length === 0) {
    const startsAt = String(formData.get("startsAt") ?? "").trim();
    const endsAt = String(formData.get("endsAt") ?? "").trim();
    if (startsAt) startsList.push(startsAt);
    if (endsAt) endsList.push(endsAt);
  }
  if (!organizerId) agendaFailTo("Elegí un organizador.");
  if (startsList.length === 0 || endsList.length === 0) {
    agendaFailTo("Cargá al menos una fecha (desde/hasta).");
  }

  const supabase = await createClient();
  const { data: eventId, error } = await supabase.rpc(
    "create_agenda_event_for_organizer",
    {
      p_organizer_id: organizerId,
      ...agendaCore(formData),
      p_ticket_url: String(formData.get("ticketUrl") ?? "").trim() || null,
      p_social_links: agendaSocial(formData),
    },
  );
  if (error || !eventId) {
    agendaFailTo(error?.message ?? "No se pudo crear el evento.");
  }

  for (let i = 0; i < startsList.length; i++) {
    if (!startsList[i] || !endsList[i]) continue;
    const { error: occError } = await supabase.rpc("add_agenda_occurrence", {
      p_event_id: eventId as string,
      p_starts_at: new Date(startsList[i]).toISOString(),
      p_ends_at: new Date(endsList[i]).toISOString(),
      p_note: notesList[i]?.trim() || null,
    });
    if (occError) agendaFailTo(occError.message, eventId as string);
  }

  const extraError = await applyAdminContactsVideoGeocode(
    supabase,
    eventId as string,
    formData,
    String(formData.get("venueName") ?? "").trim(),
  );
  if (extraError) agendaFailTo(extraError, eventId as string);

  revalidatePath("/admin/agenda");
  redirect(
    `/admin/agenda/${eventId as string}?ok=${encodeURIComponent("Evento creado en borrador")}`,
  );
}

/** Edición de datos centrales desde el detalle del admin (update ya lo permite). */
export async function updateAgendaEventAdmin(formData: FormData) {
  await requirePlatformAdminSession();
  const eventId = String(formData.get("eventId") ?? "");
  if (!eventId) agendaFailTo("Evento inválido.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_agenda_event", {
    p_event_id: eventId,
    ...agendaCore(formData),
  });
  if (error) agendaFailTo(error.message, eventId);

  const { error: linksError } = await supabase.rpc("set_agenda_event_links", {
    p_event_id: eventId,
    p_ticket_url: String(formData.get("ticketUrl") ?? "").trim() || null,
    p_social_links: agendaSocial(formData),
  });
  if (linksError) agendaFailTo(linksError.message, eventId);

  const extraError = await applyAdminContactsVideoGeocode(
    supabase,
    eventId,
    formData,
    String(formData.get("venueName") ?? "").trim(),
  );
  if (extraError) agendaFailTo(extraError, eventId);

  revalidatePath("/admin/agenda");
  redirect(
    `/admin/agenda/${eventId}?ok=${encodeURIComponent("Cambios guardados")}`,
  );
}

/** Envía a revisión (privado) o publica directo (municipal) desde el admin. */
export async function submitAgendaEventAdmin(formData: FormData) {
  await requirePlatformAdminSession();
  const eventId = String(formData.get("eventId") ?? "");
  if (!eventId) agendaFailTo("Evento inválido.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_agenda_event", {
    p_event_id: eventId,
  });
  if (error) agendaFailTo(error.message, eventId);

  revalidatePath("/admin/agenda");
  redirect(`/admin/agenda/${eventId}?ok=${encodeURIComponent("Listo")}`);
}

/** Diseño de pantalla (kiosco) desde el detalle del admin global. */
export async function updateAgendaKioskAdmin(formData: FormData) {
  await requirePlatformAdminSession();
  const eventId = String(formData.get("eventId") ?? "");
  if (!eventId) agendaFailTo("Evento inválido.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_agenda_event_kiosk", {
    p_event_id: eventId,
    p_layout: String(formData.get("layout") ?? "clasico").trim() || "clasico",
    p_description_pos:
      String(formData.get("descriptionPos") ?? "hidden").trim() || "hidden",
    p_bg_path: String(formData.get("bgPath") ?? "").trim() || null,
    p_logo_path: String(formData.get("logoPath") ?? "").trim() || null,
    p_video_url: String(formData.get("videoUrl") ?? "").trim() || null,
    p_accent_color: String(formData.get("accentColor") ?? "").trim() || null,
  });
  if (error) agendaFailTo(error.message, eventId);

  revalidatePath("/admin/agenda");
  redirect(
    `/admin/agenda/${eventId}?ok=${encodeURIComponent("Diseño de pantalla guardado")}`,
  );
}

const removeFactorSchema = z.object({
  userId: z.uuid("Usuario inválido."),
  reason: z
    .string()
    .trim()
    .min(3, "Indicá el motivo de la baja del 2FA (mínimo 3 caracteres).")
    .max(200, "El motivo no puede superar 200 caracteres."),
});

/**
 * Baja de los factores TOTP de OTRO usuario (recuperación ante bloqueo MFA,
 * M14): solo admin global, nunca sobre uno mismo, con motivo obligatorio y
 * auditoría antes (solicitud) y después (resultado, parcial si algo falló)
 * sin datos personales, con hotel_id null (acción de plataforma). Con la
 * exigencia activa exige aal2 del actor. Borrar un factor verificado cierra
 * todas las sesiones de ese usuario (lo documenta el SDK de Auth); deberá
 * volver a enrolar al entrar si la exigencia le corresponde.
 */
export async function removeUserTotpFactor(formData: FormData) {
  const session = await requirePlatformAdminSession();
  const state = await getMfaState();

  const parsed = removeFactorSchema.safeParse({
    userId: formData.get("userId"),
    reason: formData.get("reason"),
  });
  if (!parsed.success) {
    fail(parsed.error.issues[0]?.message ?? "Datos inválidos.");
  }
  const { userId, reason } = parsed.data;

  if (userId === session.user.id) {
    fail("No podés quitarte el 2FA a vos mismo desde acá: usá la pantalla de Seguridad de tu cuenta.");
  }
  if (mfaEnforcementEnabled() && state.currentLevel !== "aal2") {
    fail("Necesitás verificar tu 2FA (aal2) para quitar factores ajenos.");
  }

  const admin = createAdminClient();
  const { data: list, error: listError } = await admin.auth.admin.mfa.listFactors({ userId });
  if (listError) {
    console.error("[mfa] listFactors falló", { userId, error: listError.message });
    fail("No se pudieron leer los factores del usuario.");
  }
  const totp = (list?.factors ?? []).filter((f) => f.factor_type === "totp");
  if (totp.length === 0) fail("Ese usuario no tiene factores TOTP para quitar.");

  // Auditoría previa: si falla, no se borra nada (acción de plataforma: hotel null).
  const { error: requestAuditError } = await admin.from("audit_log").insert({
    hotel_id: null,
    actor_user_id: session.user.id,
    action: "staff.mfa_factor_removal_requested",
    entity: "user",
    entity_id: userId,
    detail: { reason, factors_count: totp.length },
  });
  if (requestAuditError) {
    console.error("[mfa] auditoría previa falló; no se borra nada", {
      userId,
      error: requestAuditError.message,
    });
    fail("No se pudo registrar la solicitud; no se quitó ningún factor.");
  }

  let verifiedRemoved = 0;
  let removed = 0;
  for (const factor of totp) {
    const { error } = await admin.auth.admin.mfa.deleteFactor({ id: factor.id, userId });
    if (error) {
      console.error("[mfa] deleteFactor falló en un factor", {
        userId,
        factorId: factor.id,
        error: error.message,
      });
      continue;
    }
    removed += 1;
    if (factor.status === "verified") verifiedRemoved += 1;
  }
  const failed = totp.length - removed;
  const partial = failed > 0;

  const { error: finalAuditError } = await admin.from("audit_log").insert({
    hotel_id: null,
    actor_user_id: session.user.id,
    action: "staff.mfa_factor_removed",
    entity: "user",
    entity_id: userId,
    detail: {
      reason,
      factors_removed: removed,
      verified_removed: verifiedRemoved,
      factors_failed: failed,
      partial,
      sessions_revoked: verifiedRemoved > 0 ? "via_delete_factor" : "none_verified",
    },
  });

  revalidatePath("/admin/usuarios");
  if (finalAuditError) {
    console.error("[mfa] auditoría final falló tras borrar factores", {
      userId,
      factorsRemoved: removed,
      error: finalAuditError.message,
    });
  }
  if (partial) {
    const auditNote = finalAuditError
      ? " (además falló la auditoría final; quedó en el log del servidor)"
      : "";
    fail(
      `Se quitaron ${removed} de ${totp.length} factor(es); quedan ${failed} por quitar.${auditNote}`,
    );
  }
  if (finalAuditError) {
    ok(
      `Se quitó el 2FA (${removed} factor(es)) del usuario ${userId}, pero la auditoría final falló: el detalle quedó en el log del servidor. Deberá volver a enrolar al entrar si le corresponde.`,
    );
  }
  ok(
    `Se quitó el 2FA (${removed} factor(es)): deberá volver a enrolar al entrar si le corresponde`,
  );
}

const setPlatformAdminSchema = z.object({
  userId: z.uuid("Usuario inválido."),
  makeAdmin: z.enum(["true", "false"], { message: "Datos inválidos." }),
  reason: z
    .string()
    .trim()
    .min(3, "Indicá el motivo (mínimo 3 caracteres).")
    .max(200, "El motivo no puede superar 200 caracteres."),
});

/**
 * Promover/degradar administrador global (M14, camino (a)): solo admin
 * global, nunca degradarse a uno mismo, nunca dejar la plataforma sin
 * globales (chequeo en servidor + trigger 0153 como barrera), con motivo
 * obligatorio, auditoría previa/final sin datos personales y aal2 del actor
 * cuando la exigencia está activa. El update va solo por el cliente admin.
 */
export async function setPlatformAdmin(formData: FormData) {
  const session = await requirePlatformAdminSession();
  const state = await getMfaState();

  const parsed = setPlatformAdminSchema.safeParse({
    userId: formData.get("userId"),
    makeAdmin: formData.get("makeAdmin"),
    reason: formData.get("reason"),
  });
  if (!parsed.success) {
    fail(parsed.error.issues[0]?.message ?? "Datos inválidos.");
  }
  const { userId, reason } = parsed.data;
  const makeAdmin = parsed.data.makeAdmin === "true";

  if (!makeAdmin && userId === session.user.id) {
    fail("No podés quitarte el rol de administrador global a vos mismo desde acá.");
  }
  if (mfaEnforcementEnabled() && state.currentLevel !== "aal2") {
    fail("Necesitás verificar tu 2FA (aal2) para cambiar administradores globales.");
  }

  const admin = createAdminClient();
  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("is_platform_admin")
    .eq("id", userId)
    .maybeSingle();
  if (profileError) {
    console.error("[platform-admin] no se pudo leer el perfil", {
      userId,
      error: profileError.message,
    });
    fail("No se pudo leer el usuario.");
  }
  if (!profile) fail("Usuario no encontrado.");
  if (makeAdmin && profile.is_platform_admin) fail("Ese usuario ya es administrador global.");
  if (!makeAdmin && !profile.is_platform_admin) fail("Ese usuario no es administrador global.");

  if (!makeAdmin) {
    const { count, error: countError } = await admin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("is_platform_admin", true);
    if (countError) {
      console.error("[platform-admin] no se pudo contar globales", {
        error: countError.message,
      });
      fail("No se pudo verificar la cantidad de administradores globales.");
    }
    if ((count ?? 0) <= 1) {
      fail("No se puede quitar al último administrador global.");
    }
  }

  const requestedAction = makeAdmin
    ? "platform.admin_grant_requested"
    : "platform.admin_revoke_requested";
  const { error: requestAuditError } = await admin.from("audit_log").insert({
    hotel_id: null,
    actor_user_id: session.user.id,
    action: requestedAction,
    entity: "user",
    entity_id: userId,
    detail: { reason },
  });
  if (requestAuditError) {
    console.error("[platform-admin] auditoría previa falló; no se cambia nada", {
      userId,
      makeAdmin,
      error: requestAuditError.message,
    });
    fail("No se pudo registrar la solicitud; no se cambió el rol.");
  }

  const { data: updatedRows, error: updateError } = await admin
    .from("profiles")
    .update({ is_platform_admin: makeAdmin })
    .eq("id", userId)
    .select("id");
  // Exactamente una fila: 0 = el perfil desapareció entre la lectura y el
  // update (carrera); se trata como fallo y queda en la auditoría final.
  const succeeded = !updateError && (updatedRows?.length ?? 0) === 1;
  if (updateError) {
    console.error("[platform-admin] update de rol falló", {
      userId,
      makeAdmin,
      error: updateError.message,
    });
  }

  const { error: finalAuditError } = await admin.from("audit_log").insert({
    hotel_id: null,
    actor_user_id: session.user.id,
    action: makeAdmin ? "platform.admin_granted" : "platform.admin_revoked",
    entity: "user",
    entity_id: userId,
    detail: { reason, result: succeeded ? "success" : "update_failed", partial: !succeeded },
  });

  revalidatePath("/admin/usuarios");
  if (!succeeded) {
    fail(
      finalAuditError
        ? "No se pudo cambiar el rol y la auditoría final falló (detalle en el log del servidor)."
        : "No se pudo cambiar el rol de administrador global.",
    );
  }
  if (finalAuditError) {
    console.error("[platform-admin] auditoría final falló tras cambiar el rol", {
      userId,
      makeAdmin,
      error: finalAuditError.message,
    });
    ok(
      `Rol ${makeAdmin ? "otorgado" : "quitado"} para el usuario ${userId}, pero la auditoría final falló: el detalle quedó en el log del servidor.`,
    );
  }
  ok(
    makeAdmin
      ? "Administrador global otorgado: deberá enrolar su 2FA al entrar si le corresponde"
      : "Rol de administrador global quitado",
  );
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
