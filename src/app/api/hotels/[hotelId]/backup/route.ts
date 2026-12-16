import { NextResponse } from "next/server";

import {
  getSession,
  requirePermission,
  requirePlatformAdminSession,
} from "@/lib/auth/session";
import { isAppError } from "@/lib/errors";
import {
  hotelBackupChunks,
  type BackupFileEntry,
  type BackupSection,
} from "@/lib/hotel-backup";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * Descarga el respaldo completo de datos del hotel (M11) como JSON.
 *
 * Puerta doble, en el servidor y en la base: permiso propio
 * `backup.download` en el hotel (solo dueño/administrador) o admin global
 * (espejo en /admin). La RPC `request_hotel_backup` vuelve a chequear y
 * audita el acto con la sesión del usuario antes de armar nada. Las filas
 * se leen con clave de servicio DESPUÉS de autorizar (el permiso de
 * respaldo es más estrecho que la suma de los `*.view` de cada tabla) y el
 * JSON se streamea por partes (páginas de 1000, ver `hotel-backup.ts`).
 */

const HOTEL_FILES_BUCKET = "website";
const STORAGE_PAGE_SIZE = 1000;

type AdminClient = ReturnType<typeof createAdminClient>;

async function listHotelFiles(admin: AdminClient, hotelId: string): Promise<BackupFileEntry[]> {
  const out: BackupFileEntry[] = [];

  async function walk(prefix: string): Promise<void> {
    for (let offset = 0; ; offset += STORAGE_PAGE_SIZE) {
      const { data, error } = await admin.storage
        .from(HOTEL_FILES_BUCKET)
        .list(prefix, { limit: STORAGE_PAGE_SIZE, offset, sortBy: { column: "name", order: "asc" } });
      if (error) throw new Error(error.message);
      if (!data || data.length === 0) return;

      for (const item of data) {
        const path = `${prefix}/${item.name}`;
        if (item.id === null) {
          await walk(path); // carpeta: bajar un nivel
          continue;
        }
        const metadata = (item.metadata ?? {}) as { size?: number; mimetype?: string };
        out.push({
          bucket: HOTEL_FILES_BUCKET,
          path,
          url: admin.storage.from(HOTEL_FILES_BUCKET).getPublicUrl(path).data.publicUrl,
          size: typeof metadata.size === "number" ? metadata.size : null,
          mimetype: metadata.mimetype ?? null,
          created_at: item.created_at ?? null,
          updated_at: item.updated_at ?? null,
        });
      }
      if (data.length < STORAGE_PAGE_SIZE) return;
    }
  }

  await walk(hotelId);
  return out;
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ hotelId: string }> },
) {
  const { hotelId } = await params;
  if (!hotelId) {
    return NextResponse.json({ error: "Falta el hotel." }, { status: 400 });
  }

  let actorId: string | null = null;
  try {
    await requirePermission(hotelId, "backup", "download");
  } catch (error) {
    if (!isAppError(error)) throw error; // redirect de MFA/login: sigue su curso
    try {
      actorId = (await requirePlatformAdminSession()).user.id;
    } catch {
      return NextResponse.json(
        { error: "Sin permiso para descargar el respaldo de este hotel." },
        { status: 403 },
      );
    }
  }
  actorId ??= (await getSession())?.user.id ?? null;

  // Puerta y auditoría en la base, con la sesión del usuario (actor real).
  const supabase = await createClient();
  const { error: auditError } = await supabase.rpc("request_hotel_backup", {
    p_hotel_id: hotelId,
  });
  if (auditError) {
    const notFound = auditError.code === "P0002";
    return NextResponse.json(
      {
        error: notFound
          ? "Hotel no encontrado."
          : "Sin permiso para descargar el respaldo de este hotel.",
      },
      { status: notFound ? 404 : 403 },
    );
  }

  const admin = createAdminClient();
  const { data: hotel, error: hotelError } = await admin
    .from("hotels")
    .select("id, slug, name")
    .eq("id", hotelId)
    .maybeSingle();
  if (hotelError || !hotel) {
    return NextResponse.json({ error: "Hotel no encontrado." }, { status: 404 });
  }

  const fetchPage = async (section: BackupSection, offset: number, limit: number) => {
    let query = admin.from(section.table).select("*").eq(section.filterColumn, hotelId);
    for (const column of section.orderBy) {
      query = query.order(column, { ascending: true });
    }
    const { data, error } = await query.range(offset, offset + limit - 1);
    if (error) throw new Error(`${section.table}: ${error.message}`);
    return (data ?? []) as unknown[];
  };

  const chunks = hotelBackupChunks(
    { fetchPage, listFiles: () => listHotelFiles(admin, hotelId) },
    {
      hotel: { id: hotel.id, slug: hotel.slug, name: hotel.name },
      generado_por: actorId,
      generado_at: new Date().toISOString(),
    },
  );

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await chunks.next();
        if (done) controller.close();
        else controller.enqueue(encoder.encode(value));
      } catch (error) {
        controller.error(error);
      }
    },
    async cancel() {
      await chunks.return(undefined).catch(() => undefined);
    },
  });

  const slug = String(hotel.slug ?? "hotel").replace(/[^a-z0-9-]+/gi, "-").toLowerCase();
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  return new NextResponse(stream, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="respaldo-${slug}-${stamp}.json"`,
    },
  });
}
