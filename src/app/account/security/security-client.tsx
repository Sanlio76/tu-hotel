"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { createClient } from "@/lib/supabase/client";

type TotpFactor = {
  id: string;
  factor_type: string;
  status: string;
  friendly_name?: string;
};

export default function SecurityClient() {
  const router = useRouter();
  const supabase = createClient();

  const [factor, setFactor] = useState<TotpFactor | null>(null);
  const [loading, setLoading] = useState(true);
  const [enrolling, setEnrolling] = useState(false);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [newFactorId, setNewFactorId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [disableCode, setDisableCode] = useState("");
  const [disabling, setDisabling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadFactors = useCallback(async () => {
    const { data } = await supabase.auth.mfa.listFactors();
    const totp = (data?.totp ?? []).find((f: TotpFactor) => f.status === "verified") ?? null;
    setFactor(totp);
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    let active = true;
    (async () => {
      const { data } = await supabase.auth.mfa.listFactors();
      if (!active) return;
      const totp = (data?.totp ?? []).find((f: TotpFactor) => f.status === "verified") ?? null;
      setFactor(totp);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [supabase]);

  async function startEnroll() {
    setError(null);
    setBusy(true);
    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: "totp",
      issuer: "tuhotel",
      friendlyName: "App de autenticación",
    });
    setBusy(false);
    if (error) {
      setError(error.message);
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
      setError(challenge.error.message);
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
      setError(verify.error.message);
      return;
    }

    setEnrolling(false);
    setQrCode(null);
    setSecret(null);
    setNewFactorId(null);
    setCode("");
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
  }

  function startDisable() {
    setError(null);
    setDisableCode("");
    setDisabling(true);
  }

  function cancelDisable() {
    setError(null);
    setDisableCode("");
    setDisabling(false);
  }

  async function confirmDisable(e: React.FormEvent) {
    e.preventDefault();
    if (!factor || disableCode.length !== 6) return;

    setError(null);
    setBusy(true);

    // Reautenticación: un código TOTP vigente antes de quitar el factor.
    const challenge = await supabase.auth.mfa.challenge({ factorId: factor.id });
    if (challenge.error) {
      setError(challenge.error.message);
      setBusy(false);
      return;
    }

    const verify = await supabase.auth.mfa.verify({
      factorId: factor.id,
      challengeId: challenge.data.id,
      code: disableCode.trim(),
    });
    if (verify.error) {
      setError(verify.error.message);
      setBusy(false);
      return;
    }

    const { error } = await supabase.auth.mfa.unenroll({ factorId: factor.id });
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }

    setDisabling(false);
    setDisableCode("");
    await loadFactors();
    router.refresh();
  }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Seguridad</h1>
        <p className="text-sm text-stone-600">
          Verificación en dos pasos para proteger tu cuenta.
        </p>
      </header>

      {error && (
        <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </p>
      )}

      {loading ? (
        <p className="text-sm text-stone-500">Cargando…</p>
      ) : factor ? (
        <section className="rounded-2xl border border-stone-200 bg-white shadow-sm p-6 shadow-sm">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
                <path d="M5 13l4 4L19 7" />
              </svg>
            </span>
            <div>
              <h2 className="font-medium text-stone-900">2FA activada</h2>
              <p className="text-sm text-stone-600">
                Tu cuenta pide un código al iniciar sesión.
              </p>
            </div>
          </div>
          {disabling ? (
            <form onSubmit={confirmDisable} className="mt-5 space-y-3">
              <p className="text-sm text-stone-700">
                Para desactivar la verificación, ingresá un código vigente de tu
                app de autenticación.
              </p>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="000000"
                value={disableCode}
                onChange={(e) =>
                  setDisableCode(e.target.value.replace(/\D/g, ""))
                }
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-center font-mono text-xl tracking-[0.5em] outline-none focus:border-brand-600"
                autoFocus
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={busy || disableCode.length !== 6}
                  className="rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-red-800 disabled:bg-stone-400"
                >
                  Desactivar 2FA
                </button>
                <button
                  type="button"
                  onClick={cancelDisable}
                  disabled={busy}
                  className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium transition-colors hover:bg-stone-100 disabled:opacity-50"
                >
                  Cancelar
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              onClick={startDisable}
              disabled={busy}
              className="mt-5 rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-700 transition-colors hover:bg-red-50 disabled:opacity-50"
            >
              Desactivar 2FA
            </button>
          )}
        </section>
      ) : (
        <section className="rounded-2xl border border-stone-200 bg-white shadow-sm p-6 shadow-sm">
          <h2 className="font-medium text-stone-900">2FA desactivada</h2>
          <p className="mt-1 text-sm text-stone-600">
            Activá la verificación en dos pasos con una app de autenticación
            (Google Authenticator, Authy, 1Password, etc.).
          </p>

          {enrolling && qrCode && (
            <div className="mt-5 space-y-4">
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
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-center font-mono text-xl tracking-[0.5em] outline-none focus:border-brand-600"
                  autoFocus
                />
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={busy || code.length !== 6}
                    className="rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700 disabled:bg-stone-400"
                  >
                    Verificar y activar
                  </button>
                  <button
                    type="button"
                    onClick={cancelEnroll}
                    className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium transition-colors hover:bg-stone-100"
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            </div>
          )}

          {!enrolling && (
            <button
              type="button"
              onClick={startEnroll}
              disabled={busy}
              className="mt-5 rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700 disabled:opacity-50"
            >
              Activar 2FA
            </button>
          )}
        </section>
      )}
    </div>
  );
}
