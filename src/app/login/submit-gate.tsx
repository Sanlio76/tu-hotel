"use client";

import { useState, type ReactNode } from "react";

import { PantallaDeCarga } from "@/components/brand/pantalla-de-carga";

/**
 * Envuelve el formulario de login: al enviar, muestra la pantalla de carga
 * sobre toda la pantalla hasta que llega la respuesta (la redirección del
 * server action desmonta este componente). No toca la action.
 */
export function SubmitGate({
  action,
  children,
}: {
  action: (formData: FormData) => Promise<void>;
  children: ReactNode;
}) {
  const [pending, setPending] = useState(false);

  return (
    <>
      <form action={action} onSubmit={() => setPending(true)} className="space-y-4">
        {children}
      </form>
      {pending && (
        <div className="fixed inset-0 z-50 bg-arena" aria-live="polite">
          <PantallaDeCarga className="min-h-dvh" />
        </div>
      )}
    </>
  );
}
