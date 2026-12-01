import { T, type Lang } from "@/lib/translations";
import {
  pesos,
  type Availability,
  type CanvasObject,
  type PublicCategory,
} from "@/lib/website";

import { submitWebBooking } from "./actions";
import { SiteCarousel } from "./site-carousel";

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

type SiteCanvasProps = {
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
  width: number;
  height: number;
  background: string;
  objects: CanvasObject[];
};

export function SiteCanvas(props: SiteCanvasProps) {
  const { width: w, height: h, background, objects } = props;

  return (
    <div
      style={{
        containerType: "inline-size",
        position: "relative",
        width: "100%",
        aspectRatio: `${w} / ${h}`,
        backgroundColor: background,
        overflow: "hidden",
      }}
    >
      {objects.map((obj) => (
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
                fontFamily: obj.fontFamily,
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
          ) : obj.type === "image" ? (
            obj.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={obj.url}
                alt={obj.alt ?? ""}
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            ) : null
          ) : obj.type === "carousel" ? (
            <SiteCarousel images={obj.images ?? []} />
          ) : obj.type === "shape" ? (
            obj.shape === "line" ? (
              <svg
                width="100%"
                height="100%"
                preserveAspectRatio="none"
                style={{ display: "block", overflow: "visible" }}
              >
                <line
                  x1="0"
                  y1="50%"
                  x2="100%"
                  y2="50%"
                  stroke={obj.stroke && obj.stroke !== "none" ? obj.stroke : "#134e48"}
                  strokeWidth={obj.strokeWidth ?? 3}
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            ) : (
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  background: obj.fill && obj.fill !== "none" ? obj.fill : "transparent",
                  border:
                    obj.stroke && obj.stroke !== "none"
                      ? `${obj.strokeWidth ?? 1}px solid ${obj.stroke}`
                      : "none",
                  borderRadius: obj.shape === "ellipse" ? "50%" : (obj.radius ?? 0),
                  boxSizing: "border-box",
                }}
              />
            )
          ) : obj.type === "path" ? (
            <svg
              width="100%"
              height="100%"
              viewBox={`0 0 ${obj.baseW ?? obj.w} ${obj.baseH ?? obj.h}`}
              preserveAspectRatio="none"
              style={{ display: "block", overflow: "visible" }}
            >
              <path
                d={obj.d ?? ""}
                fill={obj.fill && obj.fill !== "none" ? obj.fill : "none"}
                stroke={obj.stroke && obj.stroke !== "none" ? obj.stroke : "none"}
                strokeWidth={obj.strokeWidth ?? 2}
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          ) : (
            <Rooms {...props} />
          )}
        </div>
      ))}
    </div>
  );
}

function Rooms(props: SiteCanvasProps) {
  const { categories, availabilityByCategory, checkin, checkout, error, ok, hotelId, slug, lang } =
    props;
  const t = T[lang];

  return (
    <div className="h-full overflow-y-auto rounded-xl border border-stone-200 bg-white p-4">
      <h2 className="text-lg font-semibold tracking-tight">{t.habitaciones}</h2>

      {error ? (
        <p className="mt-2 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      ) : null}
      {ok ? (
        <p className="mt-2 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800">
          {ok}
        </p>
      ) : null}

      <form method="get" action={`/h/${slug}`} className="mt-3 flex flex-wrap items-end gap-2">
        <label className="text-xs text-stone-600">
          {t.ingreso}
          <input
            type="date"
            name="checkin"
            defaultValue={checkin ?? todayISO()}
            className="mt-1 w-full rounded-lg border border-stone-300 px-2 py-1.5 text-xs outline-none focus:border-stone-900"
          />
        </label>
        <label className="text-xs text-stone-600">
          {t.salida}
          <input
            type="date"
            name="checkout"
            defaultValue={checkout ?? todayISO()}
            className="mt-1 w-full rounded-lg border border-stone-300 px-2 py-1.5 text-xs outline-none focus:border-stone-900"
          />
        </label>
        <button
          type="submit"
          className="rounded-lg bg-[var(--site-primary)] px-3 py-2 text-xs font-medium text-white transition-colors hover:opacity-90"
        >
          {t.consultar}
        </button>
      </form>

      {categories.length === 0 ? (
        <p className="mt-3 rounded-lg border border-dashed border-stone-300 p-4 text-xs text-stone-600">
          {t.proximamente}
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {categories.map((category) => {
            const av = availabilityByCategory.get(category.id);
            return (
              <li key={category.id} className="rounded-lg border border-stone-200 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">{category.name}</span>
                  <span className="text-sm font-semibold">{pesos(category.base_price_cents)}</span>
                </div>
                {av && (
                  <p
                    className={`mt-1 rounded px-2 py-1 text-xs font-medium ${
                      av.available_rooms > 0 ? "bg-emerald-50 text-emerald-800" : "bg-stone-100 text-stone-600"
                    }`}
                  >
                    {av.available_rooms > 0
                      ? `${av.available_rooms} ${t.de} ${av.total_rooms} ${t.libres}`
                      : t.sinDisponibilidad}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <form action={submitWebBooking} className="mt-3 space-y-2">
        <h3 className="text-sm font-semibold">{t.solicitarReserva}</h3>
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="hotelId" value={hotelId} />
        <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />

        <input
          name="guestName"
          required
          placeholder={t.nombreCompleto}
          className="w-full rounded-lg border border-stone-300 px-3 py-1.5 text-xs outline-none focus:border-stone-900"
        />
        <input
          name="guestEmail"
          type="email"
          required
          placeholder={t.email}
          className="w-full rounded-lg border border-stone-300 px-3 py-1.5 text-xs outline-none focus:border-stone-900"
        />
        <div className="grid grid-cols-2 gap-2">
          <select name="categoryId" required defaultValue="" className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs outline-none focus:border-stone-900">
            <option value="" disabled>
              {t.elegirHabitacion}
            </option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
          <select name="rooms" defaultValue="1" className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs outline-none focus:border-stone-900">
            <option value="1">1</option>
            <option value="2">2</option>
            <option value="3">3</option>
          </select>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <input name="checkIn" type="date" required defaultValue={checkin ?? todayISO()} className="rounded-lg border border-stone-300 px-2 py-1.5 text-xs outline-none focus:border-stone-900" />
          <input name="checkOut" type="date" required defaultValue={checkout ?? todayISO()} className="rounded-lg border border-stone-300 px-2 py-1.5 text-xs outline-none focus:border-stone-900" />
        </div>
        <button
          type="submit"
          className="w-full rounded-lg bg-[var(--site-accent)] px-3 py-2 text-xs font-semibold text-[var(--site-text)] transition-transform hover:-translate-y-0.5"
        >
          {t.enviarSolicitud}
        </button>
      </form>
    </div>
  );
}
