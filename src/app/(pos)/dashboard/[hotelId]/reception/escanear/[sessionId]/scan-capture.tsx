"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";

import { submitScan } from "@/app/(app)/dashboard/[hotelId]/reception/scan-actions";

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
          "No se pudo abrir la cámara. Revisá el permiso del navegador o escribí el código en la PC.",
      });
    }
  }

  return (
    <div className="space-y-4">
      <video
        ref={videoRef}
        playsInline
        muted
        className="aspect-[4/3] w-full rounded-2xl bg-stone-900 object-cover"
      />

      {state.kind === "done" ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <p className="font-semibold">Código {state.code} enviado a la computadora.</p>
          <p className="mt-1">La reserva ya debe estar abierta en Recepción. Podés cerrar esta pestaña.</p>
        </div>
      ) : state.kind === "error" ? (
        <div className="space-y-3">
          <p className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
            {state.message}
          </p>
          <button
            type="button"
            onClick={() => void start()}
            className="min-h-12 w-full rounded-xl bg-brand-800 px-4 text-base font-semibold text-white"
          >
            Reintentar con la cámara
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void start()}
          disabled={state.kind !== "idle"}
          className="min-h-12 w-full rounded-xl bg-brand-800 px-4 text-base font-semibold text-white disabled:opacity-60"
        >
          {state.kind === "scanning"
            ? "Apuntá la cámara al pase del huésped…"
            : state.kind === "submitting"
              ? "Enviando a la computadora…"
              : "Usar cámara para escanear"}
        </button>
      )}
      <p className="text-center text-xs text-stone-500">
        Solo se usa la cámara para leer el QR. No se abre el panel completo en
        el celular.
      </p>
    </div>
  );
}
