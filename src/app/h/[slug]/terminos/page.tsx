import { cookies } from "next/headers";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import {
  legalTermsComplete,
  legalTermsTexts,
  termsSections,
} from "@/lib/legal-terms-template";
import { parseLang } from "@/lib/translations";
import { getPublicHotel, pesos } from "@/lib/website";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  try {
    const hotel = await getPublicHotel(slug);
    if (!legalTermsComplete(hotel.settings, hotel.legal)) return { title: "Términos" };
    return {
      title: `Términos y condiciones · ${hotel.name}`,
      description: `Términos y condiciones de ${hotel.name}.`,
    };
  } catch {
    return { title: "Términos" };
  }
}

/** Términos y condiciones del hotel: datos legales + textos cargados. 404 si falta lo mínimo. */
export default async function TermsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const hotel = await getPublicHotel(slug);

  if (!legalTermsComplete(hotel.settings, hotel.legal) || !hotel.legal) {
    notFound();
  }

  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get("lang")?.value);
  const depositPercent =
    typeof hotel.settings.deposit_percent === "number" ? hotel.settings.deposit_percent : null;
  const depositMinCents =
    typeof hotel.settings.deposit_min_cents === "number" ? hotel.settings.deposit_min_cents : null;
  const sections = termsSections(lang, hotel.legal, {
    depositPercent,
    depositMinLabel: depositMinCents ? pesos(depositMinCents) : null,
    checkinTime:
      typeof hotel.settings.guest_checkin_time === "string" && hotel.settings.guest_checkin_time
        ? hotel.settings.guest_checkin_time
        : null,
    checkoutTime:
      typeof hotel.settings.guest_checkout_time === "string" && hotel.settings.guest_checkout_time
        ? hotel.settings.guest_checkout_time
        : null,
    texts: legalTermsTexts(hotel.settings),
  });

  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-10">
      <h1 className="text-3xl font-semibold tracking-tight">
        {lang === "en" ? "Terms and conditions" : "Términos y condiciones"}
      </h1>
      <p className="mt-1 text-sm text-stone-500">{hotel.name}</p>

      <div className="mt-8 space-y-6">
        {sections.map((section) => (
          <section key={section.heading} className="space-y-2">
            <h2 className="text-base font-semibold text-stone-900">
              {section.heading}
            </h2>
            {section.paragraphs.map((p, i) => (
              <p key={i} className="whitespace-pre-line text-sm leading-relaxed text-stone-700">
                {p}
              </p>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
