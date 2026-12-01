/**
 * Canal entre el editor y su pestaña de vista previa.
 *
 * No guarda nada: el editor manda el borrador actual por `BroadcastChannel` y
 * el preview lo recibe. La ruta del preview exige sesión y permiso de edición,
 * así que el canal solo conecta pestañas del mismo origen y del mismo hotel.
 */
export const PREVIEW_CHANNEL_PREFIX = "site-preview:";

export type PreviewMessage =
  | { type: "ready" }
  | { type: "content"; content: unknown };

export function previewChannelName(hotelId: string): string {
  return `${PREVIEW_CHANNEL_PREFIX}${hotelId}`;
}
