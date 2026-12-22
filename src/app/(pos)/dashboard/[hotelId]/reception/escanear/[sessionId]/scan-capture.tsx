"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";

import { submitScan } from "@/app/(app)/dashboard/[hotelId]/reception/scan-actions";
import { ScanFrameOverlay } from "../../scan-frame";

type ScanState =
  | { kind: "idle" }
  | { kind: "scanning" }
  | { kind: "submitting" }
  | { kind: "done"; code: string }
  | { kind: "error"; message: string };

/**
 * Cámara del celular para la sesión de escaneo: lee el QR del pase del
 * huésped (o su código de reserva) y lo envía a la PC de recepción.
 */
export function ScanCapture({ sessionId }: { sessionId: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [state, setState] = useState<ScanState>({ kind: "idle" });
  const [manualCode, setManualCode] = useState("");

  const stopCamera = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  useEffect(() => stopCamera, [stopCamera]);

  /** Respaldo sin cámara: el código de reserva escrito a mano (H22). */
  async function submitManual(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = manualCode.trim().toUpperCase();
    if (!code) return;
    stopCamera();
    await submit(code);
  }

  async function submit(raw: string) {
    setState({ kind: "submitting" });
    const result = await submitScan(sessionId, raw);
    if ("code" in result) {
      setState({ kind: "done", code: result.code });
    } else {
      setState({ kind: "error", message: result.error });
    }
  }

  async function start() {
    setState({ kind: "scanning" });
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play();

      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      intervalRef.current = setInterval(() => {
        if (video.readyState !== video.HAVE_ENOUGH_DATA || !video.videoWidth) return;
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(image.data, image.width, image.height);
        if (decoded?.data) {
          stopCamera();
          void submit(decoded.data);
        }
      }, 300);
    } catch {
      setState({
        kind: "error",
        message:
          "No se pudo abrir la cámara. Revisá el permiso del navegador o escribí el código abajo.",
      });
    }
  }

  if (state.kind === "done") {
    return (
      <div className="py-10 text-center">
        <div
          aria-hidden="true"
          className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-[var(--rec-accent,#134E48)] text-white"
        >
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="m4 12.5 5 5L20 6.5" />
          </svg>
        </div>
        <h2 className="rec-display mt-4 text-2xl font-extrabold text-[var(--rec-ink,#1C2624)]">
          Enviado a la computadora
        </h2>
        <p className="mx-auto mt-1 max-w-xs text-sm text-[var(--rec-muted,#5C6663)]">
          La reserva {state.code} ya está abierta en Recepción. Podés cerrar esta pestaña.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[var(--rec-radius-card,18px)] bg-[#1C2624]">
        <video
          ref={videoRef}
          playsInline
          muted
          className="absolute inset-0 h-full w-full object-cover"
        />
        <ScanFrameOverlay />
      </div>

      {state.kind === "error" ? (
        <div className="space-y-3">
          <p className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
            {state.message}
          </p>
          <button
            type="button"
            onClick={() => void start()}
            className="flex min-h-[var(--rec-primary-h,56px)] w-full items-center justify-center rounded-[var(--rec-radius-btn-lg,16px)] bg-[var(--rec-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
          >
            Reintentar con la cámara
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void start()}
          disabled={state.kind !== "idle"}
          className="flex min-h-[var(--rec-primary-h,56px)] w-full items-center justify-center rounded-[var(--rec-radius-btn-lg,16px)] bg-[var(--rec-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 disabled:opacity-60"
        >
          {state.kind === "scanning"
            ? "Apuntá la cámara al pase del huésped…"
            : state.kind === "submitting"
              ? "Enviando a la computadora…"
              : "Usar cámara para escanear"}
        </button>
      )}
      <form
        onSubmit={(e) => void submitManual(e)}
        className="space-y-3 rounded-[var(--rec-radius-card,18px)] border border-[var(--rec-line,#E4E4DF)] bg-[var(--rec-surface,#FFFFFF)] p-4 shadow-sm"
        aria-label="Ingresar el código a mano"
      >
        <h2 className="text-xs font-semibold tracking-wider text-[var(--rec-muted,#5C6663)] uppercase">
          ¿No anda la cámara?
        </h2>
        <label htmlFor="manual-booking-code" className="sr-only">
          Código de la reserva
        </label>
        <input
          id="manual-booking-code"
          value={manualCode}
          onChange={(e) => setManualCode(e.target.value)}
          placeholder="Código de la reserva"
          aria-label="Código de la reserva"
          autoComplete="off"
          autoCapitalize="characters"
          inputMode="text"
          className="min-h-[var(--rec-control-h,44px)] w-full rounded-[var(--rec-radius-btn,12px)] border border-[var(--rec-line,#E4E4DF)] bg-white px-3 text-base text-[var(--rec-ink,#1C2624)] uppercase outline-none focus:border-[var(--rec-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20"
        />
        <button
          type="submit"
          disabled={!manualCode.trim() || state.kind === "submitting"}
          className="flex min-h-[var(--rec-control-h,44px)] w-full items-center justify-center rounded-[var(--rec-radius-btn,12px)] border border-[var(--rec-accent,#134E48)] bg-white px-4 font-semibold text-[var(--rec-accent,#134E48)] outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 disabled:opacity-50"
        >
          Enviar a la computadora
        </button>
      </form>
      <p className="text-center text-xs text-[var(--rec-muted,#5C6663)]">
        Solo se usa la cámara para leer el QR.
      </p>
    </div>
  );
}
