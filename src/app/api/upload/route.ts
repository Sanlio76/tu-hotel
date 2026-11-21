import { NextResponse } from "next/server";

import { requirePermission } from "@/lib/auth/session";
import { isAppError } from "@/lib/errors";
import { createAdminClient } from "@/lib/supabase/admin";

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Sube una imagen al bucket público `website`, bajo la carpeta del hotel.
 * La subida la hace el servidor con clave de servicio; el acceso se valida con
 * `requirePermission(website.edit)`. Devuelve la URL pública.
 */
export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const hotelId = String(formData.get("hotelId") ?? "");
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Falta el archivo." }, { status: 400 });
    }

    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "El archivo supera los 5 MB." },
        { status: 400 },
      );
    }

    await requirePermission(hotelId, "website", "edit");

    const admin = createAdminClient();
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-");
    const path = `${hotelId}/${Date.now()}-${safeName}`;

    const { error } = await admin.storage
      .from("website")
      .upload(path, file, { upsert: false, contentType: file.type });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const { data } = admin.storage.from("website").getPublicUrl(path);

    return NextResponse.json({ url: data.publicUrl });
  } catch (error) {
    if (isAppError(error)) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }
    return NextResponse.json(
      { error: "No se pudo subir el archivo." },
      { status: 500 },
    );
  }
}
