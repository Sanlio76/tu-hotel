"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import jsQR from "jsqr";

import { resolveScannedBookingCode } from "@/app/(app)/dashboard/[hotelId]/reception/scan-actions";
import { ScanFrameOverlay } from "../scan-frame";

/**
 * Escáner directo en el celular (recepción móvil): usa la cámara, lee el pase
 * del huésped y abre su reserva en esta misma pantalla. Incluye búsqueda
 * manual por código como respaldo.
 */
export function MobileScanner({ hotelId }: { hotelId: string }) {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [manualCode, setManualCode] = useState("");

  const stopCamera = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setScanning(false);
  }, []);

  useEffect(() => stopCamera, [stopCamera]);

  async function openRaw(raw: string) {
    setBusy(true);
    setError("");
    const result = await resolveScannedBookingCode(hotelId, raw);
    setBusy(false);
    if ("code" in result) {
      stopCamera();
      router.push(
        `/dashboard/${hotelId}/reception/movil?code=${encodeURIComponent(result.code)}`,
      );
    } else {
      setError(result.error);
    }
  }

  async function startCamera() {
    setError("");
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
      setScanning(true);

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
          if (intervalRef.current) clearInterval(intervalRef.current);
          intervalRef.current = null;
          void openRaw(decoded.data);
        }
      }, 300);
    } catch {
      setScanning(false);
      setError(
        "No se pudo abrir la cámara. Revisá el permiso del navegador o escribí el código abajo.",
      );
    }
  }

  function searchManual(e: React.FormEvent) {
    e.preventDefault();
    const code = manualCode.trim();
    if (!code) return;
    router.push(`/dashboard/${hotelId}/reception/movil?code=${encodeURIComponent(code)}`);
  }

  return (
    <div className="space-y-3">
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[var(--rec-radius-card,18px)] bg-[#1C2624]">
        <video
          ref={videoRef}
          playsInline
          muted
          className={`absolute inset-0 h-full w-full object-cover ${scanning ? "" : "invisible"}`}
        />
        <ScanFrameOverlay />
      </div>
      {error && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          {error}
        </p>
      )}
      {scanning ? (
        <button
          type="button"
          onClick={stopCamera}
          className="flex min-h-[var(--rec-control-h,44px)] w-full items-center justify-center rounded-[var(--rec-radius-btn-lg,16px)] border border-[var(--rec-line,#E4E4DF)] bg-white px-4 text-base font-semibold text-[var(--rec-accent,#134E48)] outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
        >
          {busy ? "Buscando la reserva…" : "Cancelar escaneo"}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void startCamera()}
          className="flex min-h-[var(--rec-primary-h,56px)] w-full items-center justify-center rounded-[var(--rec-radius-btn-lg,16px)] bg-[var(--rec-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 focus-visible:ring-offset-2"
        >
          Escanear pase del huésped
        </button>
      )}
      <form onSubmit={searchManual} className="flex gap-2">
        <input
          value={manualCode}
          onChange={(e) => setManualCode(e.target.value)}
          placeholder="O escribí el código (R-1042)"
          autoComplete="off"
          aria-label="Código de reserva"
          className="min-h-[var(--rec-control-h,44px)] min-w-0 flex-1 rounded-[var(--rec-radius-btn,12px)] border border-[var(--rec-line,#E4E4DF)] bg-white px-3 text-base text-[var(--rec-ink,#1C2624)] uppercase outline-none focus:border-[var(--rec-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20"
        />
        <button
          type="submit"
          className="min-h-[var(--rec-control-h,44px)] shrink-0 rounded-[var(--rec-radius-btn,12px)] border border-[var(--rec-accent,#134E48)] bg-white px-4 font-semibold text-[var(--rec-accent,#134E48)] outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
        >
          Buscar
        </button>
      </form>
    </div>
  );
}
