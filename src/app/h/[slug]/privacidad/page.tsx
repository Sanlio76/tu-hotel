import { cookies } from "next/headers";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import {
  legalDataComplete,
  privacyPolicySections,
} from "@/lib/legal-privacy-template";
import { parseLang } from "@/lib/translations";
import { getPublicHotel } from "@/lib/website";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  try {
    const hotel = await getPublicHotel(slug);
    if (!legalDataComplete(hotel.legal)) return { title: "Privacidad" };
    return {
      title: `Política de privacidad · ${hotel.name}`,
      description: `Política de privacidad de ${hotel.name}.`,
    };
  } catch {
    return { title: "Privacidad" };
  }
}

/** Política de privacidad del hotel (plantilla con sus datos legales). 404 si faltan. */
export default async function PrivacyPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const hotel = await getPublicHotel(slug);

  if (!legalDataComplete(hotel.legal)) {
    notFound();
  }

  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get("lang")?.value);
  const sections = privacyPolicySections(lang, hotel.legal);

  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-10">
      <h1 className="text-3xl font-semibold tracking-tight">
        {lang === "en" ? "Privacy policy" : "Política de privacidad"}
      </h1>
      <p className="mt-1 text-sm text-stone-500">{hotel.name}</p>

      <div className="mt-8 space-y-6">
        {sections.map((section) => (
          <section key={section.heading} className="space-y-2">
            <h2 className="text-base font-semibold text-stone-900">
              {section.heading}
            </h2>
            {section.paragraphs.map((p, i) => (
              <p key={i} className="text-sm leading-relaxed text-stone-700">
                {p}
              </p>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
