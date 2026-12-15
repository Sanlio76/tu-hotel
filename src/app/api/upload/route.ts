import { NextResponse } from "next/server";

import {
  requireAgendaEditorSession,
  requirePermission,
  requirePlatformAdminSession,
} from "@/lib/auth/session";
import { isAppError } from "@/lib/errors";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeUploadName, validateImage } from "@/lib/image-upload";
import { validatePdf } from "@/lib/pdf-upload";

/**
 * Sube una imagen a un bucket público (`website` para hoteles con
 * `website.edit`, o `agenda` para editores de agenda activos — Paquete 13).
 * La subida la hace el servidor con clave de servicio; el acceso se valida
 * ANTES de mirar el archivo. Devuelve la URL pública (y la ruta en agenda).
 */
export async function POST(request: Request) {
  try {
    // Corte temprano por tamaño declarado: el multipart más grande que acepta
    // cualquier tipo de esta ruta es el video (20 MB). Sin esto, un body
    // gigante se parsea entero antes de autorizar y validar.
    const declaredLength = Number(request.headers.get("content-length") ?? "");
    if (Number.isFinite(declaredLength) && declaredLength > 20 * 1024 * 1024) {
      return NextResponse.json({ error: "El archivo supera el tamaño permitido." }, { status: 413 });
    }

    const formData = await request.formData();
    const bucket = String(formData.get("bucket") ?? "website");
    const hotelId = String(formData.get("hotelId") ?? "");
    const kind = String(formData.get("kind") ?? "image");

    // Autorizar antes de mirar el archivo: un llamador sin permiso no debe
    // poder hacer que el servidor parsee o valide su contenido.
    let agendaOrganizerId: string | null = null;
    if (bucket === "agenda") {
      try {
        agendaOrganizerId = (await requireAgendaEditorSession()).organizerId;
      } catch {
        // El admin global también puede subir material de agenda (carga asistida).
        await requirePlatformAdminSession();
        agendaOrganizerId = String(formData.get("folder") ?? "").trim() || "plataforma";
      }
    } else if (bucket === "website") {
      // El PDF de reglas es configuración del hotel: pide settings.manage, no website.edit.
      // Lo mismo los archivos del portal del huésped (subdir "portal", Paquete 26 M3),
      // que se cargan desde Configuración: settings.manage tanto para imagen como PDF.
      const requestedSubdir = String(formData.get("subdir") ?? "");
      if (kind === "pdf" || requestedSubdir === "portal") {
        await requirePermission(hotelId, "settings", "manage");
      } else {
        await requirePermission(hotelId, "website", "edit");
      }
    } else {
      return NextResponse.json({ error: "Bucket inválido." }, { status: 400 });
    }

    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Falta el archivo." }, { status: 400 });
    }

    let mime = "";
    if (kind === "video") {
      // Video de evento: solo bucket agenda, mp4/webm, máx. 20 MB.
      if (bucket !== "agenda") {
        return NextResponse.json({ error: "El video se sube al bucket de agenda." }, { status: 400 });
      }
      if (file.size > 20 * 1024 * 1024) {
        return NextResponse.json({ error: "El video supera los 20 MB." }, { status: 400 });
      }
      const ext = file.name.toLowerCase().split(".").pop() ?? "";
      if (!["mp4", "webm"].includes(ext) || !["video/mp4", "video/webm", ""].includes(file.type)) {
        return NextResponse.json(
          { error: "Solo se aceptan videos mp4 o webm." },
          { status: 400 },
        );
      }
      mime = ext === "webm" ? "video/webm" : "video/mp4";
    } else if (kind === "pdf") {
      // PDF de reglas del hotel (Paquete 24, Paso 1b): solo bucket website,
      // application/pdf + .pdf + firma %PDF-, máx. 10 MB. Sin procesar el contenido.
      if (bucket !== "website") {
        return NextResponse.json({ error: "El PDF se sube al bucket del sitio." }, { status: 400 });
      }
      const validation = await validatePdf(file);
      if (!validation.ok) {
        return NextResponse.json({ error: validation.error }, { status: 400 });
      }
      mime = validation.mime;
    } else {
      const validation = await validateImage(file);
      if (!validation.ok) {
        return NextResponse.json({ error: validation.error }, { status: 400 });
      }
      mime = validation.mime;
    }

    const admin = createAdminClient();
    const safeName = safeUploadName(file.name);
    const folder = bucket === "agenda" ? agendaOrganizerId : hotelId;
    // Subcarpeta del hotel en el bucket: "portal" solo si la pide quien carga
    // desde el editor del portal (validado arriba con settings.manage);
    // cualquier otro valor cae a la carpeta histórica (pdf → reglas, resto raíz).
    const requestedSubdir = String(formData.get("subdir") ?? "");
    const subdir =
      kind === "video"
        ? "videos"
        : requestedSubdir === "portal" && bucket === "website"
          ? "portal"
          : kind === "pdf"
            ? "reglas"
            : "";
    const path = subdir
      ? `${folder}/${subdir}/${Date.now()}-${safeName}`
      : `${folder}/${Date.now()}-${safeName}`;

    const { error } = await admin.storage
      .from(bucket)
      .upload(path, file, { upsert: false, contentType: mime });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const { data } = admin.storage.from(bucket).getPublicUrl(path);

    return NextResponse.json({ url: data.publicUrl, path });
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
