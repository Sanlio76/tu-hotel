"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import {
  MAX_TOTP_FACTORS,
  ownFactorRemovalBlock,
  totpEnrollmentAllowed,
} from "@/lib/auth/mfa-policy";
import { createClient } from "@/lib/supabase/client";

type TotpFactor = {
  id: string;
  factor_type: string;
  status: string;
  friendly_name?: string;
};

const DEFAULT_NAMES = ["Celular principal", "Respaldo"];

export default function SecurityClient({ mfaRequired }: { mfaRequired: boolean }) {
  const router = useRouter();
  const supabase = createClient();

  const [factors, setFactors] = useState<TotpFactor[]>([]);
  const [loading, setLoading] = useState(true);
  const [enrolling, setEnrolling] = useState(false);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [newFactorId, setNewFactorId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [friendlyName, setFriendlyName] = useState("");
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const verified = factors.filter((f) => f.status === "verified");
  const unverified = factors.filter((f) => f.status !== "verified");

  const loadFactors = useCallback(async () => {
    const { data } = await supabase.auth.mfa.listFactors();
    setFactors((data?.totp ?? []) as TotpFactor[]);
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    let active = true;
    (async () => {
      const { data } = await supabase.auth.mfa.listFactors();
      if (!active) return;
      setFactors((data?.totp ?? []) as TotpFactor[]);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [supabase]);

  function defaultName(): string {
    return DEFAULT_NAMES[Math.min(factors.length, DEFAULT_NAMES.length - 1)] ?? "Respaldo";
  }

  async function startEnroll() {
    setError(null);
    if (!totpEnrollmentAllowed(factors.length)) {
      setError(`Ya tenés el máximo de ${MAX_TOTP_FACTORS} factores TOTP.`);
      return;
    }
    setBusy(true);
    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: "totp",
      issuer: "tuhotel",
      friendlyName: friendlyName.trim() || defaultName(),
    });
    setBusy(false);
    if (error) {
      setError("No pudimos activar el 2FA. Probá de nuevo.");
      return;
    }
    setNewFactorId(data.id);
    setQrCode(data.totp.qr_code);
    setSecret(data.totp.secret);
    setCode("");
    setEnrolling(true);
  }

  async function verifyEnroll(e: React.FormEvent) {
    e.preventDefault();
    if (!newFactorId) return;
    setError(null);
    setBusy(true);

    const challenge = await supabase.auth.mfa.challenge({ factorId: newFactorId });
    if (challenge.error) {
      setError("El código no es correcto.");
      setBusy(false);
      return;
    }

    const verify = await supabase.auth.mfa.verify({
      factorId: newFactorId,
      challengeId: challenge.data.id,
      code: code.trim(),
    });
    setBusy(false);
    if (verify.error) {
      setError("El código no es correcto.");
      return;
    }

    setEnrolling(false);
    setQrCode(null);
    setSecret(null);
    setNewFactorId(null);
    setCode("");
    setFriendlyName("");
    await loadFactors();
    router.refresh();
  }

  async function cancelEnroll() {
    if (newFactorId) {
      await supabase.auth.mfa.unenroll({ factorId: newFactorId });
    }
    setEnrolling(false);
    setQrCode(null);
    setSecret(null);
    setNewFactorId(null);
    setCode("");
    setError(null);
    await loadFactors();
  }

  async function startRemove(factor: TotpFactor) {
    setError(null);
    setBusy(true);
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    setBusy(false);
    const block = ownFactorRemovalBlock({
      mfaRequired,
      currentLevel: aal?.currentLevel ?? null,
      verifiedRemaining: verified.length - 1,
    });
    if (block === "needs-aal2") {
      setError(
        "Para quitar un factor verificado primero completá el desafío de 6 dígitos.",
      );
      return;
    }
    if (block === "last-factor-required") {
      setError(
        "Tu rol de administración exige la verificación en dos pasos: no podés quedarte sin ningún factor verificado.",
      );
      return;
    }
    setRemovingId(factor.id);
  }

  async function confirmRemove(factor: TotpFactor) {
    setError(null);
    setBusy(true);
    const { error } = await supabase.auth.mfa.unenroll({ factorId: factor.id });
    setBusy(false);
    if (error) {
      setError("No pudimos quitar el factor. Probá de nuevo.");
      return;
    }
    setRemovingId(null);
    await loadFactors();
    router.refresh();
  }

  async function cancelUnverified(factor: TotpFactor) {
    setError(null);
    setBusy(true);
    const { error } = await supabase.auth.mfa.unenroll({ factorId: factor.id });
    setBusy(false);
    if (error) {
      setError("No pudimos quitar el factor. Probá de nuevo.");
      return;
    }
    await loadFactors();
  }

  const enrollForm = (
    <div className="mt-5 space-y-3">
      <label className="block text-sm text-stone-700">
        Nombre del factor
        <input
          type="text"
          value={friendlyName}
          onChange={(e) => setFriendlyName(e.target.value)}
          placeholder={defaultName()}
          maxLength={40}
          className="mt-1 min-h-[var(--acc-control-h,44px)] w-full rounded-[var(--acc-radius-btn-lg,16px)] border border-[var(--acc-line,#E4E4DF)] bg-white px-3 py-2 text-base text-[var(--acc-ink,#1C2624)] outline-none focus:border-[var(--acc-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20 sm:text-sm"
        />
      </label>
      {enrolling && qrCode ? (
        <div className="space-y-4">
          <p className="text-sm text-stone-700">
            1. Escaneá este código con tu app de autenticación:
          </p>
          <div
            className="inline-block rounded-2xl border border-stone-200 bg-white shadow-sm p-3"
            dangerouslySetInnerHTML={{ __html: qrCode }}
          />
          {secret && (
            <p className="text-sm text-stone-600">
              2. Si no podés escanear, ingresá esta clave manualmente:{" "}
              <code className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-xs break-all">
                {secret}
              </code>
            </p>
          )}
          <form onSubmit={verifyEnroll} className="space-y-3">
            <p className="text-sm text-stone-700">
              3. Escribí el código de 6 dígitos de la app:
            </p>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="000000"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              className="min-h-[var(--acc-primary-h,56px)] w-full rounded-[var(--acc-radius-btn-lg,16px)] border border-[var(--acc-line,#E4E4DF)] bg-white px-3 py-2 text-center font-mono text-xl tracking-[0.5em] text-[var(--acc-ink,#1C2624)] outline-none focus:border-[var(--acc-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20"
              autoFocus
            />
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busy || code.length !== 6}
                className="min-h-[var(--acc-primary-h,56px)] flex-1 rounded-[var(--acc-radius-btn-lg,16px)] bg-[var(--acc-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm transition-colors hover:bg-brand-700 disabled:bg-stone-400 sm:flex-none"
              >
                Verificar y activar
              </button>
              <button
                type="button"
                onClick={cancelEnroll}
                disabled={busy}
                className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium transition-colors hover:bg-stone-100"
              >
                Cancelar
              </button>
            </div>
          </form>
        </div>
      ) : (
        <button
          type="button"
          onClick={startEnroll}
          disabled={busy}
          className="min-h-[var(--acc-primary-h,56px)] w-full rounded-[var(--acc-radius-btn-lg,16px)] bg-[var(--acc-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm transition-colors hover:bg-brand-700 disabled:opacity-50"
        >
          Activar 2FA
        </button>
      )}
    </div>
  );

  return (
    <div className="w-full space-y-6">
      <header className="space-y-1">
        <h1 className="acc-display text-3xl font-extrabold tracking-tight text-[var(--acc-ink,#1C2624)]">Seguridad</h1>
        <p className="text-sm text-[var(--acc-muted,#5C6663)]">
          Verificación en dos pasos para proteger tu cuenta.
        </p>
      </header>

      {error && (
        <p
          role="alert"
          className="rounded-[var(--acc-radius-btn-lg,16px)] bg-[#FDECEA] px-4 py-3 text-sm font-bold text-red-900"
        >
          {error}{" "}
          {error.includes("desafío") && (
            <Link href="/mfa" className="font-medium underline">
              Completar el desafío
            </Link>
          )}
        </p>
      )}

      {loading ? (
        <p className="text-sm text-stone-500">Cargando…</p>
      ) : (
        <>
          <section className="rounded-[var(--acc-radius-card,18px)] border border-[var(--acc-line,#E4E4DF)] bg-[var(--acc-surface,#FFFFFF)] p-5 shadow-sm">
            <div className="flex items-center gap-3">
              <span
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${
                  verified.length > 0
                    ? "bg-[var(--acc-accent,#134E48)] text-white"
                    : "bg-stone-100 text-stone-500"
                }`}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
                  <path d="M5 13l4 4L19 7" />
                </svg>
              </span>
              <div>
                <h2 className="font-medium text-stone-900">
                  {verified.length > 0 ? "2FA activada" : "2FA desactivada"}
                </h2>
                <p className="text-sm text-stone-600">
                  {verified.length > 0
                    ? `Tu cuenta pide un código al iniciar sesión (${verified.length} de ${MAX_TOTP_FACTORS} factores).`
                    : "Activá la verificación en dos pasos con una app de autenticación (Google Authenticator, Authy, 1Password, etc.)."}
                </p>
              </div>
            </div>

            {verified.map((factor) => (
              <div
                key={factor.id}
                className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[var(--acc-radius-btn-lg,16px)] border border-[var(--acc-line,#E4E4DF)] bg-[var(--acc-bg,#F7F7F5)] p-3"
              >
                <div>
                  <p className="text-sm font-medium text-stone-900">
                    {factor.friendly_name || "App de autenticación"}
                  </p>
                  <p className="text-xs text-stone-500">Verificado</p>
                </div>
                {removingId === factor.id ? (
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-sm text-stone-700">
                      ¿Quitar este factor? Tu sesión sigue verificada (aal2).
                    </span>
                    <button
                      type="button"
                      onClick={() => confirmRemove(factor)}
                      disabled={busy}
                      className="rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-red-800 disabled:bg-stone-400"
                    >
                      Sí, quitar
                    </button>
                    <button
                      type="button"
                      onClick={() => setRemovingId(null)}
                      disabled={busy}
                      className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium transition-colors hover:bg-stone-100"
                    >
                      Cancelar
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => startRemove(factor)}
                    disabled={busy}
                    className="rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-700 transition-colors hover:bg-red-50 disabled:opacity-50"
                  >
                    Quitar factor
                  </button>
                )}
              </div>
            ))}

            {unverified.map((factor) => (
              <div
                key={factor.id}
                className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[var(--acc-radius-btn-lg,16px)] border border-[var(--acc-line,#E4E4DF)] bg-[var(--acc-bg,#F7F7F5)] p-3"
              >
                <div>
                  <p className="text-sm font-medium text-stone-900">
                    {factor.friendly_name || "App de autenticación"}
                  </p>
                  <p className="text-xs text-stone-500">Pendiente de verificación</p>
                </div>
                <button
                  type="button"
                  onClick={() => cancelUnverified(factor)}
                  disabled={busy}
                  className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium transition-colors hover:bg-stone-100 disabled:opacity-50"
                >
                  Cancelar registro
                </button>
              </div>
            ))}

            {totpEnrollmentAllowed(factors.length) ? (
              enrollForm
            ) : (
              <p className="mt-4 text-sm text-stone-600">
                Ya tenés el máximo de {MAX_TOTP_FACTORS} factores TOTP. Quitar uno para agregar
                otro.
              </p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
