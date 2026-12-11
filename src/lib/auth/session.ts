import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { mfaRequirement, type MfaState } from "@/lib/auth/mfa-policy";
import { AppError } from "@/lib/errors";
import { isModuleEnabled, moduleKeyForPermission } from "@/lib/hotel-modules";
import { can, type PermissionGrant } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export type SessionUser = {
  id: string;
  email: string;
  fullName: string;
  isPlatformAdmin: boolean;
  /** Editor de agenda activo (Paquete 13): sin membresías de hotel. */
  agendaEditor: { organizerId: string; active: boolean } | null;
};

export type HotelAccess = {
  hotelId: string;
  hotelName: string;
  hotelSlug: string;
  timezone: string;
  roleCode: string;
  roleName: string;
  roles: Array<{ code: string; name: string }>;
  permissions: PermissionGrant[];
  enabledModules: string[];
  modulesConfigured: boolean;
  /** Restricción de puntos de venta para vender (sin restricción = todos). */
  posRestricted: boolean;
  posPointIds: string[] | null;
};

export type SessionContext = {
  user: SessionUser;
  hotels: HotelAccess[];
};

type SessionContextRow = {
  full_name?: string | null;
  is_platform_admin?: boolean;
  agenda_editor?: { organizer_id?: string; active?: boolean } | null;
  hotels?: Array<{
    hotel_id: string;
    hotel_name: string;
    hotel_slug: string;
    timezone?: string | null;
    role_code: string;
    role_name: string;
    enabled_modules?: string[] | null;
    modules_configured?: boolean | null;
    pos_restricted?: boolean | null;
    pos_point_ids?: string[] | null;
    roles?: Array<{ code: string; name: string }> | null;
    permissions: PermissionGrant[];
  }>;
};

/**
 * Contexto de sesión: usuario + hoteles a los que pertenece + permisos.
 * Cacheado por request. Si no hay sesión devuelve null.
 * Optimizado: una sola llamada RPC (`get_session_context`) trae perfil,
 * membresías, hoteles y permisos (antes eran 3 consultas separadas).
 */
export const getSession = cache(async (): Promise<SessionContext | null> => {
  // La sesión depende de la request (cookies) y del reloj del servidor
  // (expiración de tokens en Supabase): nunca se prerenderiza.
  await connection();

  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: context } = await supabase.rpc("get_session_context");

  const ctx = (context ?? {}) as SessionContextRow;

  const hotels: HotelAccess[] = (ctx.hotels ?? []).map((h) => ({
    hotelId: h.hotel_id,
    hotelName: h.hotel_name ?? "",
    hotelSlug: h.hotel_slug ?? "",
    timezone: h.timezone ?? "America/Argentina/Buenos_Aires",
    roleCode: h.role_code ?? "",
    roleName: h.role_name ?? "",
    roles:
      h.roles && h.roles.length > 0
        ? h.roles
        : [{ code: h.role_code ?? "", name: h.role_name ?? "" }],
    enabledModules: h.enabled_modules ?? [],
    modulesConfigured: h.modules_configured ?? false,
    posRestricted: h.pos_restricted ?? false,
    posPointIds: h.pos_point_ids ?? null,
    permissions: h.permissions ?? [],
  }));

  return {
    user: {
      id: user.id,
      email: user.email ?? "",
      fullName: ctx.full_name ?? "",
      isPlatformAdmin: ctx.is_platform_admin ?? false,
      agendaEditor: ctx.agenda_editor?.organizer_id
        ? {
            organizerId: ctx.agenda_editor.organizer_id,
            active: ctx.agenda_editor.active ?? false,
          }
        : null,
    },
    hotels,
  };
});

/**
 * Nivel de garantía de la sesión actual. Cacheado por request para no repetir
 * la llamada cuando el layout y una acción lo necesitan.
 */
export const getMfaState = cache(async (): Promise<MfaState> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();

  return {
    currentLevel: data?.currentLevel ?? null,
    nextLevel: data?.nextLevel ?? null,
  };
});

export async function requireSession(): Promise<SessionContext> {
  const session = await getSession();
  if (!session) {
    throw new AppError("UNAUTHENTICATED", "Se requiere iniciar sesión.");
  }

  // Defensa en profundidad cuando el requerimiento esté activo: no alcanza con
  // el chequeo del layout, porque las server actions y las rutas API no pasan
  // por él. Hoy está desactivado en local/staging (D-080).
  const requirement = mfaRequirement(session, await getMfaState());
  if (requirement === "challenge") {
    redirect("/mfa");
  }
  if (requirement === "enroll") {
    redirect("/account/security?requerido=1");
  }

  return session;
}

export async function requirePlatformAdminSession(): Promise<SessionContext> {
  const session = await requireSession();
  if (!session.user.isPlatformAdmin) {
    throw new AppError(
      "FORBIDDEN",
      "Esta sección es exclusiva del administrador global.",
    );
  }
  return session;
}

/**
 * Guarda de página para el panel global: si no es administrador global,
 * responde 404 (sin filtrar que la ruta existe). Usar al principio de cada
 * page/route handler bajo (platform), antes de crear clientes.
 */
export async function requirePlatformAdminPage(): Promise<SessionContext> {
  const session = await getSession();
  if (!session?.user.isPlatformAdmin) {
    notFound();
  }
  return session;
}

export type AgendaEditorAccess = {
  session: SessionContext;
  organizerId: string;
};

/**
 * Guarda de página para el portal de editores de agenda: solo un editor
 * activo; el resto recibe 404 (sin filtrar que la ruta existe). Usar en el
 * layout Y al principio de cada page/route handler bajo (editor).
 */
export async function requireAgendaEditorPage(): Promise<AgendaEditorAccess> {
  const session = await getSession();
  const editor = session?.user.agendaEditor;
  if (!session || !editor?.active) {
    notFound();
  }
  return { session, organizerId: editor.organizerId };
}

/** Igual que la versión de página, pero para server actions (ERROR, no 404). */
export async function requireAgendaEditorSession(): Promise<AgendaEditorAccess> {
  const session = await requireSession();
  const editor = session.user.agendaEditor;
  if (!editor?.active) {
    throw new AppError(
      "FORBIDDEN",
      "Esta sección es exclusiva de los editores de agenda.",
    );
  }
  return { session, organizerId: editor.organizerId };
}

export async function requireHotelAccess(
  hotelId: string,
): Promise<HotelAccess> {
  const session = await requireSession();
  const hotel = session.hotels.find((item) => item.hotelId === hotelId);

  if (!hotel) {
    throw new AppError("FORBIDDEN", "No tenés acceso a este hotel.");
  }

  return hotel;
}

/**
 * Guard de permisos en servidor. Se llama en cada acción sensible antes de
 * tocar datos; no alcanza con ocultar el botón en la interfaz.
 */
export async function requirePermission(
  hotelId: string,
  module: string,
  action: string,
  options?: { screen?: string },
): Promise<HotelAccess> {
  const hotel = await requireHotelAccess(hotelId);

  // Módulo desactivado por el admin global: la pantalla no existe (404).
  const screenKey = options?.screen ?? moduleKeyForPermission(module);
  if (!isModuleEnabled(hotel, screenKey)) {
    notFound();
  }

  if (!can(hotel.permissions, module, action)) {
    throw new AppError(
      "FORBIDDEN",
      `Permiso insuficiente para ${module}.${action}.`,
    );
  }

  return hotel;
}
