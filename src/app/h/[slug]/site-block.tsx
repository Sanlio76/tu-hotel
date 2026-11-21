import Image from "next/image";

import { T, type Lang } from "@/lib/translations";
import {
  contactOf,
  galleryOf,
  heroOf,
  pesos,
  servicesOf,
  textOf,
  type Availability,
  type Block,
  type PublicCategory,
} from "@/lib/website";

import { submitWebBooking } from "./actions";

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

type SiteBlockProps = {
  block: Block;
  hotelName: string;
  hotelId: string;
  slug: string;
  lang: Lang;
  categories: PublicCategory[];
  availabilityByCategory: Map<string, Availability>;
  checkin?: string;
  checkout?: string;
  error?: string;
  ok?: string;
};

export function SiteBlock(props: SiteBlockProps) {
  switch (props.block.type) {
    case "hero":
      return <Hero {...props} />;
    case "canvas":
      return <Canvas {...props} />;
    case "rooms":
      return <Rooms {...props} />;
    case "services":
      return <Services {...props} />;
    case "gallery":
      return <Gallery {...props} />;
    case "contact":
      return <Contact {...props} />;
    case "text":
      return <Text {...props} />;
    default:
      return null;
  }
}

function Hero({ block, hotelName, lang }: SiteBlockProps) {
  const hero = heroOf(block, lang);
  const gallery = galleryOf(block);
  const image = gallery[0];
  const t = T[lang];

  return (
    <section className="relative overflow-hidden bg-[var(--site-primary)] text-white">
      {image ? (
        <Image
          src={image.url}
          alt={image.alt}
          fill
          priority
          className="object-cover opacity-45"
          sizes="100vw"
        />
      ) : null}
      {image ? (
        <div className="absolute inset-0 bg-gradient-to-t from-[var(--site-primary)] to-transparent" />
      ) : null}
      <div className="relative mx-auto flex w-full max-w-5xl flex-col items-start gap-5 px-6 py-28 sm:py-32">
        <h1 className="max-w-3xl text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
          {hotelName}
        </h1>
        {hero.subtitle ? (
          <p className="max-w-xl text-lg text-white/90">{hero.subtitle}</p>
        ) : null}
        {hero.body ? (
          <p className="max-w-xl text-sm text-white/70">{hero.body}</p>
        ) : null}
        <div className="mt-2">
          <a
            href="#rooms"
            className="inline-block rounded-lg bg-[var(--site-accent)] px-6 py-3 text-sm font-semibold text-[var(--site-text)] shadow-sm transition-transform hover:-translate-y-0.5 hover:shadow-md"
          >
            {t.verHabitaciones}
          </a>
        </div>
      </div>
    </section>
  );
}

function Canvas({ block }: SiteBlockProps) {
  const content = block.content as {
    width: number;
    height: number;
    background: string;
    objects: Array<{
      id: string;
      type: "text" | "image";
      x: number;
      y: number;
      w: number;
      h: number;
      text?: string;
      fontSize?: number;
      color?: string;
      align?: "left" | "center" | "right";
      bold?: boolean;
      url?: string;
      alt?: string;
    }>;
  };
  const w = content.width ?? 1000;
  const h = content.height ?? 700;
  return (
    <section
      style={{
        containerType: "inline-size",
        position: "relative",
        width: "100%",
        aspectRatio: `${w} / ${h}`,
        backgroundColor: content.background ?? "#f8f4eb",
        overflow: "hidden",
      }}
    >
      {(content.objects ?? []).map((obj) => (
        <div
          key={obj.id}
          style={{
            position: "absolute",
            left: `${(obj.x / w) * 100}%`,
            top: `${(obj.y / h) * 100}%`,
            width: `${(obj.w / w) * 100}%`,
            height: `${(obj.h / h) * 100}%`,
          }}
        >
          {obj.type === "text" ? (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent:
                  obj.align === "center" ? "center" : obj.align === "right" ? "flex-end" : "flex-start",
                height: "100%",
                color: obj.color,
                fontSize: `${((obj.fontSize ?? 24) / w) * 100}cqw`,
                fontWeight: obj.bold ? 700 : 400,
                textAlign: obj.align,
                lineHeight: 1.2,
                whiteSpace: "pre-wrap",
                overflow: "hidden",
              }}
            >
              {obj.text}
            </div>
          ) : obj.url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={obj.url} alt={obj.alt ?? ""} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          ) : null}
        </div>
      ))}
    </section>
  );
}

function Rooms(props: SiteBlockProps) {
  const { categories, availabilityByCategory, checkin, checkout, error, ok, hotelId, slug, lang } =
    props;
  const t = T[lang];

  return (
    <section id="rooms" className="mx-auto w-full max-w-5xl px-6 py-12">
      <h2 className="text-2xl font-semibold tracking-tight">{t.habitaciones}</h2>
      <p className="mt-1 text-stone-600">{t.elegirFechas}</p>

      {error ? (
        <p className="mt-4 rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </p>
      ) : null}
      {ok ? (
        <p className="mt-4 rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-800">
          {ok}
        </p>
      ) : null}

      <form method="get" action={`/h/${slug}`} className="mt-4 flex flex-wrap items-end gap-3">
        <label className="text-xs text-stone-600">
          {t.ingreso}
          <input
            type="date"
            name="checkin"
            defaultValue={checkin ?? todayISO()}
            className="mt-1 rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
          />
        </label>
        <label className="text-xs text-stone-600">
          {t.salida}
          <input
            type="date"
            name="checkout"
            defaultValue={checkout ?? todayISO()}
            className="mt-1 rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
          />
        </label>
        <button
          type="submit"
          className="rounded-lg bg-[var(--site-primary)] px-4 py-2 text-sm font-medium text-white transition-colors hover:opacity-90"
        >
          {t.consultar}
        </button>
      </form>

      {categories.length === 0 ? (
        <p className="mt-6 rounded-xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
          {t.proximamente}
        </p>
      ) : (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2">
          {categories.map((category) => {
            const av = availabilityByCategory.get(category.id);
            return (
              <li key={category.id} className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="text-lg font-medium">{category.name}</h3>
                  <span className="text-lg font-semibold">
                    {pesos(category.base_price_cents)}
                  </span>
                </div>
                <p className="mt-1 text-xs text-stone-500">{t.porNoche}</p>
                {category.description ? (
                  <p className="mt-3 text-sm text-stone-600">{category.description}</p>
                ) : null}
                <p className="mt-3 text-sm text-stone-600">
                  {t.hasta} {category.max_occupancy} {t.huespedes}
                </p>
                {av ? (
                  <p
                    className={`mt-3 rounded-lg px-3 py-2 text-sm font-medium ${
                      av.available_rooms > 0
                        ? "bg-emerald-50 text-emerald-800"
                        : "bg-stone-100 text-stone-600"
                    }`}
                  >
                    {av.available_rooms > 0
                      ? `${av.available_rooms} ${t.de} ${av.total_rooms} ${t.libres}`
                      : t.sinDisponibilidad}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <form action={submitWebBooking} className="mt-8 grid gap-4 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:grid-cols-2">
        <h3 className="text-lg font-semibold sm:col-span-2">{t.solicitarReserva}</h3>
        <p className="text-sm text-stone-600 sm:col-span-2">{t.completarFormulario}</p>
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="hotelId" value={hotelId} />
        <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />

        <label className="text-xs text-stone-600">
          {t.nombreCompleto}
          <input name="guestName" required className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900" />
        </label>
        <label className="text-xs text-stone-600">
          {t.email}
          <input name="guestEmail" type="email" required className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900" />
        </label>
        <label className="text-xs text-stone-600">
          {t.telefono}
          <input name="guestPhone" className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900" />
        </label>
        <label className="text-xs text-stone-600">
          {t.categoria}
          <select name="categoryId" required defaultValue="" className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-900">
            <option value="" disabled>{t.elegirHabitacion}</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>{category.name}</option>
            ))}
          </select>
        </label>
        <label className="text-xs text-stone-600">
          {t.ingreso}
          <input name="checkIn" type="date" required defaultValue={checkin ?? todayISO()} className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900" />
        </label>
        <label className="text-xs text-stone-600">
          {t.salida}
          <input name="checkOut" type="date" required defaultValue={checkout ?? todayISO()} className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900" />
        </label>
        <label className="text-xs text-stone-600">
          {t.habitaciones}
          <select name="rooms" defaultValue="1" className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-900">
            <option value="1">1</option>
            <option value="2">2</option>
            <option value="3">3</option>
          </select>
        </label>
        <button type="submit" className="sm:col-span-2 rounded-lg bg-[var(--site-accent)] px-4 py-2.5 text-sm font-semibold text-[var(--site-text)] transition-transform hover:-translate-y-0.5 hover:shadow-md">
          {t.enviarSolicitud}
        </button>
      </form>
    </section>
  );
}

function Services({ block, lang }: SiteBlockProps) {
  const services = servicesOf(block, lang);
  if (services.length === 0) return null;
  const t = T[lang];

  return (
    <section className="border-t border-stone-200 bg-white">
      <div className="mx-auto w-full max-w-5xl px-6 py-12">
        <h2 className="text-2xl font-semibold tracking-tight">{t.servicios}</h2>
        <ul className="mt-6 grid gap-4 sm:grid-cols-2">
          {services.map((service, i) => (
            <li key={i} className="rounded-2xl border border-stone-200 p-5 shadow-sm transition-shadow hover:shadow-md">
              <h3 className="font-medium">{service.title}</h3>
              <p className="mt-1 text-sm text-stone-600">{service.description}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Gallery({ block, lang }: SiteBlockProps) {
  const gallery = galleryOf(block);
  if (gallery.length === 0) return null;
  const t = T[lang];

  return (
    <section className="mx-auto w-full max-w-5xl px-6 py-12">
      <h2 className="text-2xl font-semibold tracking-tight">{t.galeria}</h2>
      <ul className="mt-6 grid gap-4 sm:grid-cols-2">
        {gallery.map((image, i) => (
          <li key={i} className="relative aspect-[3/2] overflow-hidden rounded-xl border border-stone-200 bg-stone-100">
            <Image src={image.url} alt={image.alt} fill className="object-cover" sizes="(max-width: 640px) 100vw, 50vw" />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Contact({ block, lang }: SiteBlockProps) {
  const contact = contactOf(block);
  if (!contact.phone && !contact.email && !contact.address) return null;
  const t = T[lang];

  return (
    <section className="border-t border-stone-200 bg-white">
      <div className="mx-auto w-full max-w-5xl px-6 py-12">
        <h2 className="text-2xl font-semibold tracking-tight">{t.contacto}</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          {contact.phone ? (
            <div className="rounded-2xl border border-stone-200 p-5 shadow-sm">
              <h3 className="text-sm font-semibold uppercase text-stone-500">{t.telefono}</h3>
              <p className="mt-2">{contact.phone}</p>
            </div>
          ) : null}
          {contact.email ? (
            <div className="rounded-2xl border border-stone-200 p-5 shadow-sm">
              <h3 className="text-sm font-semibold uppercase text-stone-500">{t.email}</h3>
              <p className="mt-2">{contact.email}</p>
            </div>
          ) : null}
          {contact.address ? (
            <div className="rounded-2xl border border-stone-200 p-5 shadow-sm">
              <h3 className="text-sm font-semibold uppercase text-stone-500">Dirección</h3>
              <p className="mt-2">{contact.address}</p>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function Text({ block, lang }: SiteBlockProps) {
  const text = textOf(block, lang);
  if (!text.title && !text.body) return null;

  return (
    <section className="mx-auto w-full max-w-5xl px-6 py-12">
      {text.title ? (
        <h2 className="text-2xl font-semibold tracking-tight">{text.title}</h2>
      ) : null}
      {text.body ? <p className="mt-3 text-stone-600">{text.body}</p> : null}
    </section>
  );
}
