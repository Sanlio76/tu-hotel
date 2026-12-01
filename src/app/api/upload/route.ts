import { NextResponse } from "next/server";

import { requirePermission } from "@/lib/auth/session";
import { isAppError } from "@/lib/errors";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeUploadName, validateImage } from "@/lib/image-upload";

/**
 * Sube una imagen al bucket público `website`, bajo la carpeta del hotel.
 * La subida la hace el servidor con clave de servicio; el acceso se valida con
 * `requirePermission(website.edit)`. Devuelve la URL pública.
 */
export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const hotelId = String(formData.get("hotelId") ?? "");

    // Autorizar antes de mirar el archivo: un llamador sin permiso no debe
    // poder hacer que el servidor parsee o valide su contenido.
    await requirePermission(hotelId, "website", "edit");

    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Falta el archivo." }, { status: 400 });
    }

    const validation = await validateImage(file);
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const admin = createAdminClient();
    const safeName = safeUploadName(file.name);
    const path = `${hotelId}/${Date.now()}-${safeName}`;

    const { error } = await admin.storage
      .from("website")
      .upload(path, file, { upsert: false, contentType: validation.mime });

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
