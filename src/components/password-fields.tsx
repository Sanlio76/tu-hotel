"use client";

import { useRef, useState } from "react";

// 32 símbolos sin caracteres ambiguos (0/O/1/l): la selección por bits es uniforme.
const ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";
const LENGTH = 20;

function generatePassword(): string {
  const bytes = new Uint8Array(LENGTH);
  crypto.getRandomValues(bytes);
  let value = "";
  for (const byte of bytes) value += ALPHABET[byte & 31];
  return value;
}

/**
 * Campos de contraseña para el alta y el restablecimiento.
 * La contraseña se genera en el navegador (nunca viaja por la URL) y se puede
 * mostrar o copiar para entregarla por un canal seguro.
 */
export function PasswordFields() {
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);
  const [visible, setVisible] = useState(false);
  const [copied, setCopied] = useState(false);

  function generate() {
    const value = generatePassword();
    if (passwordRef.current) passwordRef.current.value = value;
    if (confirmRef.current) confirmRef.current.value = value;
    setVisible(true);
    setCopied(false);
  }

  async function copy() {
    const value = passwordRef.current?.value;
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="space-y-1">
        <span className="block text-xs font-medium text-stone-600">
          Contraseña (mín. 12)
        </span>
        <input
          ref={passwordRef}
          name="password"
          type={visible ? "text" : "password"}
          required
          minLength={12}
          maxLength={72}
          autoComplete="new-password"
          className="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm outline-none focus:border-stone-900"
        />
      </label>

      <label className="space-y-1">
        <span className="block text-xs font-medium text-stone-600">
          Repetir contraseña
        </span>
        <input
          ref={confirmRef}
          name="passwordConfirm"
          type={visible ? "text" : "password"}
          required
          minLength={12}
          maxLength={72}
          autoComplete="new-password"
          className="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm outline-none focus:border-stone-900"
        />
      </label>

      <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
        <button
          type="button"
          onClick={generate}
          className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium transition-colors hover:bg-stone-100"
        >
          Generar contraseña
        </button>
        <button
          type="button"
          onClick={() => setVisible((value) => !value)}
          className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium transition-colors hover:bg-stone-100"
        >
          {visible ? "Ocultar" : "Mostrar"}
        </button>
        <button
          type="button"
          onClick={copy}
          className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium transition-colors hover:bg-stone-100"
        >
          {copied ? "Copiada" : "Copiar"}
        </button>
        <span className="text-xs text-stone-500">
          Se genera en el navegador; no se guarda en el sistema.
        </span>
      </div>
    </div>
  );
}
