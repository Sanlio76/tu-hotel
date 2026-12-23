import { cookies } from "next/headers";

import { BrandLogo } from "@/components/brand-logo";
import { isSupabaseConfigured } from "@/lib/env";
import { parseLang, type Lang } from "@/lib/translations";

import { signIn } from "./actions";
import { LanguageSelector } from "./language-selector";
import { PasswordField } from "./password-field";
import { SubmitGate } from "./submit-gate";
import { bricolage, inter } from "@/app/(app)/dashboard/[hotelId]/reception/fonts";
import "./acceso-tokens.css";

const TEXT = {
  es: {
    leftTitle: "Todo tu hotel, en un solo lugar.",
    leftSubtitle:
      "Reservas, recepción, calendario y reportes en una plataforma única, con los datos de cada hotel bien separados.",
    leftPoints: [
      "Reservas y calendario en un solo lugar",
      "Sitio web y reservas online para tu hotel",
      "Permisos por hotel y por rol",
    ],
    leftFooter: "tuhotel.app",
    title: "Iniciar sesión",
    subtitle: "Cada hotel ve únicamente sus propios datos.",
    email: "Correo",
    emailPlaceholder: "nombre@hotel.com",
    password: "Contraseña",
    passwordPlaceholder: "Tu contraseña",
    showPassword: "Mostrar contraseña",
    hidePassword: "Ocultar contraseña",
    show: "Mostrar",
    hide: "Ocultar",
    enter: "Entrar",
    forgot:
      "¿Olvidaste tu contraseña? Pedile a quien administra tu hotel que la restablezca.",
  },
  en: {
    leftTitle: "Everything about your hotel, in one place.",
    leftSubtitle:
      "Bookings, reception, calendar and reports in a single platform, with each hotel's data kept separate.",
    leftPoints: [
      "Bookings and calendar in one place",
      "Website and online booking for your hotel",
      "Permissions per hotel and per role",
    ],
    leftFooter: "tuhotel.app",
    title: "Log in",
    subtitle: "Each hotel only sees its own data.",
    email: "Email",
    emailPlaceholder: "name@hotel.com",
    password: "Password",
    passwordPlaceholder: "Your password",
    showPassword: "Show password",
    hidePassword: "Hide password",
    show: "Show",
    hide: "Hide",
    enter: "Log in",
    forgot: "Forgot your password? Ask whoever manages your hotel to reset it.",
  },
} as const;

// La página lee searchParams, la cookie de idioma y la configuración en cada request.
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const configured = isSupabaseConfigured();
  const lang: Lang = parseLang((await cookies()).get("lang")?.value);
  const t = TEXT[lang];
  // Solo errores conocidos de la action; ante cualquier otro valor del parámetro se
  // muestra el genérico (sin imprimir texto arbitrario ni revelar si el email existe).
  const errorText = error
    ? error === "Completá correo y contraseña"
      ? lang === "en"
        ? "Enter your email and password."
        : "Completá correo y contraseña"
      : lang === "en"
        ? "Incorrect email or password."
        : "Correo o contraseña incorrectos."
    : null;

  return (
    <main
      className={`${inter.variable} ${bricolage.variable} acceso-scope flex min-h-dvh w-full bg-[var(--acc-bg,#F7F7F5)] text-tinta`}
    >
      <aside className="relative hidden w-[42%] max-w-[560px] flex-col justify-between overflow-hidden bg-brand-800 px-10 py-10 text-white lg:flex xl:px-14">
        <div
          aria-hidden="true"
          className="absolute -right-28 -top-28 size-80 rounded-full border-[28px] border-white/10"
        />
        <div
          aria-hidden="true"
          className="absolute -bottom-32 -left-24 size-72 rounded-full bg-accent-600/25"
        />
        <BrandLogo variant="dark" size="md" className="relative" />

        <div className="relative max-w-md">
          <h2 className="font-brand text-4xl font-bold leading-[1.12] tracking-tight xl:text-5xl">
            {t.leftTitle}
          </h2>
          <p className="mt-4 text-base leading-relaxed text-white/75">{t.leftSubtitle}</p>
          <ul className="mt-8 space-y-3.5">
            {t.leftPoints.map((point) => (
              <li key={point} className="flex items-start gap-3 text-[15px] leading-snug">
                <span
                  aria-hidden="true"
                  className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-accent-600 text-[11px] font-bold text-white"
                >
                  ✓
                </span>
                {point}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-white/55">{t.leftFooter}</p>
      </aside>

      <section className="relative flex flex-1 flex-col px-6 py-5 sm:px-10">
        <div className="flex items-center justify-between gap-3">
          <span className="lg:hidden">
            <BrandLogo size="md" />
          </span>
          <span className="hidden lg:block" />
          <LanguageSelector lang={lang} />
        </div>

        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[380px]">
            <h1 className="acc-display text-3xl font-extrabold tracking-tight text-[var(--acc-ink,#1C2624)]">
              {t.title}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[var(--acc-muted,#5C6663)]">{t.subtitle}</p>

            {!configured && (
              <p className="mt-5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                {lang === "en" ? (
                  <>
                    This environment is not connected to Supabase yet. Copy{" "}
                    <code className="font-mono">.env.example</code> to{" "}
                    <code className="font-mono">.env.local</code> and enter your staging project
                    credentials.
                  </>
                ) : (
                  <>
                    El entorno todavía no está conectado a Supabase. Copiá{" "}
                    <code className="font-mono">.env.example</code> a{" "}
                    <code className="font-mono">.env.local</code> y completá las credenciales del
                    proyecto de staging.
                  </>
                )}
              </p>
            )}

            {errorText && (
              <p
                role="alert"
                className="mt-5 rounded-[var(--acc-radius-btn-lg,16px)] bg-[#FDECEA] px-4 py-3 text-sm font-bold text-red-900"
              >
                {errorText}
              </p>
            )}

            <div className="mt-6">
              <SubmitGate action={signIn}>
                <div className="space-y-1.5">
                  <label htmlFor="email" className="text-sm font-bold text-[var(--acc-ink,#1C2624)]">
                    {t.email}
                  </label>
                  <input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    disabled={!configured}
                    placeholder={t.emailPlaceholder}
                    className="h-12 w-full rounded-[var(--acc-radius-btn-lg,16px)] border border-[var(--acc-line,#E4E4DF)] bg-white px-3 text-base text-tinta outline-none transition-colors focus:border-[var(--acc-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20 disabled:bg-stone-100"
                  />
                </div>

                <PasswordField
                  label={t.password}
                  placeholder={t.passwordPlaceholder}
                  showLabel={t.show}
                  hideLabel={t.hide}
                  showAriaLabel={t.showPassword}
                  hideAriaLabel={t.hidePassword}
                  disabled={!configured}
                />

                <button
                  type="submit"
                  disabled={!configured}
                  className="min-h-[var(--acc-primary-h,56px)] w-full rounded-[var(--acc-radius-btn-lg,16px)] bg-[var(--acc-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:bg-stone-400"
                >
                  {t.enter}
                </button>

                <p className="pt-1 text-center text-sm leading-relaxed text-[var(--acc-muted,#5C6663)]">
                  {t.forgot}
                </p>
              </SubmitGate>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
