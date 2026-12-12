"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Sondea el estado de la venta QR hasta que el webhook la confirma pagada. */
export function QrPoller({ saleId }: { saleId: string }) {
  const router = useRouter();

  useEffect(() => {
    let alive = true;
    const id = setInterval(async () => {
      try {
        const res = await fetch(`/api/pos/sale-status?saleId=${saleId}`);
        if (!res.ok) return;
        const data = (await res.json()) as { status?: string };
        if (alive && data.status && data.status !== "pending_payment") {
          clearInterval(id);
          router.refresh();
        }
      } catch {
        // Se reintenta en el próximo intervalo.
      }
    }, 4000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [saleId, router]);

  return (
    <p className="mt-2 text-center text-xs font-medium" role="status">
      Esperando el pago… (se confirma solo)
    </p>
  );
}
