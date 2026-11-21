import { cache } from "react";

import { AppError } from "@/lib/errors";
import { can, type PermissionGrant } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export type SessionUser = {
  id: string;
  email: string;
  fullName: string;
  isPlatformAdmin: boolean;
};

export type HotelAccess = {
  hotelId: string;
  hotelName: string;
  hotelSlug: string;
  roleCode: string;
  roleName: string;
  permissions: PermissionGrant[];
};

export type SessionContext = {
  user: SessionUser;
  hotels: HotelAccess[];
};

type MembershipRow = {
  hotel_id: string;
  role_id: string;
  roles: { code: string; name: string } | null;
  hotels: { id: string; name: string; slug: string; status: string } | null;
};

type RolePermissionRow = {
  role_id: string;
  permissions: { module: string; action: string } | null;
};

/**
 * Contexto de sesión: usuario + hoteles a los que pertenece + permisos.
 * Cacheado por request. Si no hay sesión devuelve null.
 */
export const getSession = cache(async (): Promise<SessionContext | null> => {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, is_platform_admin")
    .eq("id", user.id)
    .maybeSingle<{ full_name: string; is_platform_admin: boolean }>();

  const { data: membershipData } = await supabase
    .from("memberships")
    .select("hotel_id, role_id, roles(code, name), hotels(id, name, slug, status)")
    .eq("user_id", user.id)
    .eq("status", "active");

  const memberships = (membershipData ?? []) as unknown as MembershipRow[];
  const activeMemberships = memberships.filter(
    (row) => row.hotels?.status === "active",
  );

  const roleIds = [...new Set(activeMemberships.map((row) => row.role_id))];

  let grantsByRole = new Map<string, PermissionGrant[]>();

  if (roleIds.length > 0) {
    const { data: grantData } = await supabase
      .from("role_permissions")
      .select("role_id, permissions(module, action)")
      .in("role_id", roleIds);

    const grants = (grantData ?? []) as unknown as RolePermissionRow[];

    grantsByRole = grants.reduce((map, row) => {
      if (!row.permissions) return map;
      const list = map.get(row.role_id) ?? [];
      list.push({
        module: row.permissions.module,
        action: row.permissions.action,
      });
      map.set(row.role_id, list);
      return map;
    }, new Map<string, PermissionGrant[]>());
  }

  const hotels: HotelAccess[] = activeMemberships.map((row) => ({
    hotelId: row.hotel_id,
    hotelName: row.hotels?.name ?? "",
    hotelSlug: row.hotels?.slug ?? "",
    roleCode: row.roles?.code ?? "",
    roleName: row.roles?.name ?? "",
    permissions: grantsByRole.get(row.role_id) ?? [],
  }));

  return {
    user: {
      id: user.id,
      email: user.email ?? "",
      fullName: profile?.full_name ?? "",
      isPlatformAdmin: profile?.is_platform_admin ?? false,
    },
    hotels,
  };
});

export async function requireSession(): Promise<SessionContext> {
  const session = await getSession();
  if (!session) {
    throw new AppError("UNAUTHENTICATED", "Se requiere iniciar sesión.");
  }
  return session;
}

export async function requirePlatformAdmin(): Promise<SessionContext> {
  const session = await requireSession();
  if (!session.user.isPlatformAdmin) {
    throw new AppError(
      "FORBIDDEN",
      "Esta sección es exclusiva del administrador global.",
    );
  }
  return session;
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
): Promise<HotelAccess> {
  const hotel = await requireHotelAccess(hotelId);

  if (!can(hotel.permissions, module, action)) {
    throw new AppError(
      "FORBIDDEN",
      `Permiso insuficiente para ${module}.${action}.`,
    );
  }

  return hotel;
}
