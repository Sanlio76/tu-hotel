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
  }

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
        className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium transition-colors hover:bg-stone-100"
      >
        Escanear con celular
      </button>
      {error && <p className="max-w-64 text-xs text-red-700">{error}</p>}
      {sessionId && qrDataUrl && (
        <div className="w-64 rounded-2xl border border-stone-200 bg-white shadow-sm p-4 text-center shadow-sm">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qrDataUrl} alt="QR para escanear con el celular" className="mx-auto h-44 w-44" />
          <p className="mt-2 text-xs leading-relaxed text-stone-600">
            Abrí este QR con el celular (sesión iniciada como recepción) y
            escaneá el pase del huésped. La reserva aparece acá sola.
          </p>
          <p className="mt-1 text-xs font-medium text-stone-500">
            Vence en {minutes}:{seconds}
          </p>
          <p className="mt-2 break-all text-[10px] text-stone-400">{sessionUrl}</p>
          <button
            type="button"
            onClick={cancel}
            className="mt-2 text-xs font-medium text-stone-500 underline hover:text-stone-900"
          >
            Cancelar
          </button>
        </div>
      )}
    </div>
  );
}
