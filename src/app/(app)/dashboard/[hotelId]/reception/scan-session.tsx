"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";

import { createScanSession } from "./scan-actions";
import { createClient } from "@/lib/supabase/client";

/**
 * Botón «Escanear con celular» de Recepción (PC): muestra un QR de sesión para
 * abrir con el celular solo la cámara; cuando el celular envía el código
 * escaneado, esta pantalla abre sola esa reserva.
 */
export function ScanSessionLauncher({ hotelId }: { hotelId: string }) {
  const router = useRouter();
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [sessionUrl, setSessionUrl] = useState("");
  const [remainingSec, setRemainingSec] = useState(300);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  async function start() {
    setError("");
    const result = await createScanSession(hotelId);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    const url = `${window.location.origin}/dashboard/${hotelId}/reception/escanear/${result.sessionId}`;
    setSessionId(result.sessionId);
    setSessionUrl(url);
    setRemainingSec(300);
    setQrDataUrl(await QRCode.toDataURL(url, { margin: 1, width: 220 }));
  }

  function cancel() {
    setSessionId(null);
    setQrDataUrl(null);
    setError("");
    setCopied(false);
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(sessionUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("No se pudo copiar el enlace.");
    }
  }

  // Escape cierra el diálogo de la sesión.
  useEffect(() => {
    if (!sessionId) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setSessionId(null);
        setQrDataUrl(null);
        setCopied(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sessionId]);

  // Consulta de la sesión cada 2 segundos hasta que llegue el código.
  useEffect(() => {
    if (!sessionId) return;
    const supabase = createClient();
    const timer = setInterval(async () => {
      const { data } = await supabase
        .from("reception_scan_sessions")
        .select("scanned_code")
        .eq("id", sessionId)
        .maybeSingle();
      const code = data?.scanned_code as string | null | undefined;
      if (code) {
        clearInterval(timer);
        router.replace(
          `/dashboard/${hotelId}/reception?tab=llegadas&code=${encodeURIComponent(code)}`,
        );
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [sessionId, hotelId, router]);

  // Cuenta regresiva de la sesión (5 minutos).
  useEffect(() => {
    if (!sessionId) return;
    const timer = setInterval(() => {
      setRemainingSec((sec) => {
        if (sec <= 1) {
          clearInterval(timer);
          setSessionId(null);
          setQrDataUrl(null);
          setError("La sesión venció. Tocá «Escanear con celular» para generar otra.");
          return 0;
        }
        return sec - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [sessionId]);

  const minutes = Math.floor(remainingSec / 60);
  const seconds = String(remainingSec % 60).padStart(2, "0");

  return (
    <div className="flex flex-col items-end gap-2">
      <button
        type="button"
        onClick={() => void start()}
        className="inline-flex min-h-[var(--rec-control-h,44px)] items-center justify-center gap-2 rounded-[var(--rec-radius-btn,12px)] bg-[var(--rec-accent,#134E48)] px-4 text-sm font-semibold text-white shadow-sm transition-colors outline-none hover:bg-brand-700 focus-visible:ring-2 focus-visible:ring-brand-600/40 focus-visible:ring-offset-1"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M4 12h16" />
        </svg>
        Escanear con celular
      </button>
      {error && !sessionId && <p className="max-w-64 text-xs text-red-700">{error}</p>}
      {sessionId && qrDataUrl && (
        <div className="fixed inset-0 z-50 grid place-items-center p-4">
          <button
            type="button"
            aria-label="Cerrar"
            onClick={cancel}
            className="absolute inset-0 h-full w-full cursor-default bg-[rgba(20,32,30,0.55)]"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Escanear con celular"
            className="relative w-full max-w-[440px] rounded-[24px] bg-white p-6 text-center shadow-xl"
          >
            <h2 className="rec-display text-2xl font-extrabold text-[var(--rec-ink,#1C2624)]">
              Escaneá con el celular
            </h2>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={qrDataUrl}
              alt="QR para escanear con el celular"
              width={220}
              height={220}
              className="mx-auto mt-4 h-[220px] w-[220px]"
            />
            <p className="mt-4 text-sm leading-relaxed text-[var(--rec-muted,#5C6663)]">
              Abrí este QR con el celular (con la sesión de recepción iniciada) y escaneá el pase
              del huésped. La reserva se abre acá sola.
            </p>
            <p className="mt-2 text-[15px] font-bold text-[var(--rec-accent,#134E48)]">
              Vence en {minutes}:{seconds}
            </p>
            {error && <p className="mt-2 text-xs text-red-700">{error}</p>}
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void copyLink()}
                className="flex min-h-[var(--rec-control-h,44px)] items-center justify-center rounded-[var(--rec-radius-btn,12px)] border border-[var(--rec-accent,#134E48)] bg-white px-4 font-semibold text-[var(--rec-accent,#134E48)] outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
              >
                {copied ? "¡Copiado!" : "Copiar enlace"}
              </button>
              <button
                type="button"
                onClick={cancel}
                className="flex min-h-[var(--rec-control-h,44px)] items-center justify-center rounded-[var(--rec-radius-btn,12px)] border border-[var(--rec-accent,#134E48)] bg-white px-4 font-semibold text-[var(--rec-accent,#134E48)] outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
