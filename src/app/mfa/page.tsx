"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { createClient } from "@/lib/supabase/client";

import { bricolage, inter } from "@/app/(app)/dashboard/[hotelId]/reception/fonts";
import "../login/acceso-tokens.css";

export default function MfaPage() {
  const router = useRouter();
  const supabase = createClient();

  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);

    const { data: factors, error: factorsError } =
      await supabase.auth.mfa.listFactors();
    if (factorsError) {
      setError("No pudimos verificar tu código. Probá de nuevo.");
      setBusy(false);
      return;
    }

    const factor = factors?.totp?.[0];
    if (!factor) {
      router.replace("/dashboard");
      return;
    }

    const challenge = await supabase.auth.mfa.challenge({ factorId: factor.id });
    if (challenge.error) {
      setError("No pudimos verificar tu código. Probá de nuevo.");
      setBusy(false);
      return;
    }

    const verify = await supabase.auth.mfa.verify({
      factorId: factor.id,
      challengeId: challenge.data.id,
      code: code.trim(),
    });
    if (verify.error) {
      setError("El código no es correcto.");
      setBusy(false);
      return;
    }

    router.replace("/dashboard");
    router.refresh();
  }

  return (
    <main
      className={`${inter.variable} ${bricolage.variable} acceso-scope flex min-h-dvh w-full flex-col justify-center bg-[var(--acc-bg,#F7F7F5)] px-4 py-10`}
    >
      <div className="mx-auto w-full max-w-md rounded-none bg-transparent sm:rounded-[var(--acc-radius-card,18px)] sm:border sm:border-[var(--acc-line,#E4E4DF)] sm:bg-[var(--acc-surface,#FFFFFF)] sm:p-6 sm:shadow-sm">
        <header className="space-y-2">
          <p className="text-sm font-bold text-[var(--acc-accent,#134E48)]">Verificación en dos pasos</p>
          <h1 className="acc-display text-3xl font-extrabold tracking-tight text-[var(--acc-ink,#1C2624)]">
            Ingresá el código
          </h1>
          <p className="text-sm text-[var(--acc-muted,#5C6663)]">
            Abrí tu app de autenticación y escribí el código de 6 dígitos.
          </p>
        </header>

        {error && (
          <p
            role="alert"
            className="mt-4 rounded-[var(--acc-radius-btn-lg,16px)] bg-[#FDECEA] px-4 py-3 text-sm font-bold text-red-900"
          >
            {error}
          </p>
        )}

        <form onSubmit={submit} className="mt-5 space-y-4">
          <input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="000000"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            className="min-h-[var(--acc-primary-h,56px)] w-full rounded-[var(--acc-radius-btn-lg,16px)] border border-[var(--acc-line,#E4E4DF)] bg-white px-3 text-center font-mono text-2xl tracking-[0.5em] text-[var(--acc-ink,#1C2624)] outline-none focus:border-[var(--acc-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20"
            autoFocus
          />
          <button
            type="submit"
            disabled={busy || code.length !== 6}
            className="min-h-[var(--acc-primary-h,56px)] w-full rounded-[var(--acc-radius-btn-lg,16px)] bg-[var(--acc-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:bg-stone-400"
          >
            {busy ? "Verificando…" : "Verificar"}
          </button>
        </form>
      </div>
    </main>
  );
}
