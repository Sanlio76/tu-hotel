/**
 * Enlaces de video para el elemento «Video» del sitio (YouTube/Vimeo).
 *
 * El hotel pega un enlace cualquiera de los formatos habituales; el sistema
 * extrae **solo el identificador** con validación estricta y arma él mismo la
 * dirección del reproductor (`youtube-nocookie.com` o `player.vimeo.com`).
 * Nunca se guarda ni se muestra el enlace pegado como tal, ni código ajeno:
 * cualquier entrada que no matchee exactamente un formato conocido se rechaza.
 */

export type VideoProvider = "youtube" | "vimeo";

export type VideoRef = {
  provider: VideoProvider;
  id: string;
};

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const VIMEO_ID = /^\d{1,12}$/;

const YOUTUBE_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"]);
const YOUTUBE_SHORT_HOSTS = new Set(["youtu.be", "www.youtu.be"]);

/** Referencia válida desde un id ya extraído (para datos guardados). */
export function videoRefOf(value: {
  videoProvider?: string | null;
  videoId?: string | null;
}): VideoRef | null {
  const id = value.videoId ?? "";
  if (value.videoProvider === "youtube" && YOUTUBE_ID.test(id)) return { provider: "youtube", id };
  if (value.videoProvider === "vimeo" && VIMEO_ID.test(id)) return { provider: "vimeo", id };
  return null;
}

/**
 * Extrae el identificador de un enlace de YouTube o Vimeo.
 * Acepta: youtube.com/watch?v=…, /shorts/{id}, /embed/{id}, /live/{id},
 * youtu.be/{id} y vimeo.com/{id} (también player.vimeo.com/video/{id}),
 * siempre https (o http), sin credenciales embebidas.
 */
export function parseVideoUrl(input: string): VideoRef | null {
  const raw = input.trim();
  if (!raw || raw.length > 2048) return null;

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password) return null;

  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split("/").filter(Boolean);

  if (YOUTUBE_HOSTS.has(host)) {
    let id: string | null = null;
    if (url.pathname === "/watch") {
      id = url.searchParams.get("v");
    } else if (
      segments.length === 2 &&
      (segments[0] === "shorts" || segments[0] === "embed" || segments[0] === "live")
    ) {
      id = segments[1];
    }
    return id && YOUTUBE_ID.test(id) ? { provider: "youtube", id } : null;
  }

  if (YOUTUBE_SHORT_HOSTS.has(host)) {
    const id = segments[0] ?? null;
    return id && segments.length === 1 && YOUTUBE_ID.test(id) ? { provider: "youtube", id } : null;
  }

  if (host === "vimeo.com") {
    const id = segments[0] ?? null;
    return id && segments.length === 1 && VIMEO_ID.test(id) ? { provider: "vimeo", id } : null;
  }

  if (host === "player.vimeo.com") {
    const id = segments[1] ?? null;
    return segments[0] === "video" && id && VIMEO_ID.test(id) ? { provider: "vimeo", id } : null;
  }

  return null;
}

/** Dirección del reproductor: siempre los dominios ya permitidos por la CSP. */
export function videoEmbedUrl(ref: VideoRef): string {
  return ref.provider === "youtube"
    ? `https://www.youtube-nocookie.com/embed/${ref.id}`
    : `https://player.vimeo.com/video/${ref.id}`;
}

/** Dirección canónica para mostrar en el panel como valor del campo de enlace. */
export function videoCanonicalUrl(ref: VideoRef): string {
  return ref.provider === "youtube"
    ? `https://www.youtube.com/watch?v=${ref.id}`
    : `https://vimeo.com/${ref.id}`;
}

/**
 * Portada para la fachada click-to-load. YouTube tiene miniatura determinista;
 * Vimeo no (sin llamar a su API oEmbed), así que ahí va null y la fachada
 * muestra el fondo con el botón de reproducir.
 */
export function videoThumbnailUrl(ref: VideoRef): string | null {
  return ref.provider === "youtube" ? `https://i.ytimg.com/vi/${ref.id}/hqdefault.jpg` : null;
}
