import Link from "next/link";

import { requirePlatformAdminPage } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";

// Resumen del administrador global: solo conteos y estados (sin datos de huéspedes).

export default async function AdminHomePage() {
  await requirePlatformAdminPage();

  const admin = createAdminClient();

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const [
    { data: hotels },
    { count: usersCount },
    { data: monthBookings },
    { data: paymentAccounts },
  ] = await Promise.all([
    admin
      .from("hotels")
      .select("id, name, slug, status, published")
      .order("name", { ascending: true }),
    admin.from("profiles").select("id", { count: "exact", head: true }),
    admin
      .from("bookings")
      .select("hotel_id")
      .gte("created_at", monthStart.toISOString()),
    admin
      .from("hotel_payment_accounts")
      .select("hotel_id, enabled, sandbox, access_token_secret_id, webhook_secret_secret_id"),
  ]);

  const hotelRows = hotels ?? [];
  const active = hotelRows.filter((h) => h.status === "active").length;
  const suspended = hotelRows.filter((h) => h.status === "suspended").length;
  const bookingsByHotel = new Map<string, number>();
  for (const b of monthBookings ?? []) {
    bookingsByHotel.set(b.hotel_id, (bookingsByHotel.get(b.hotel_id) ?? 0) + 1);
  }
  const totalBookingsMonth = (monthBookings ?? []).length;

  const payByHotel = new Map(
    (paymentAccounts ?? []).map((a) => [a.hotel_id, a]),
  );

  const sinCobros = hotelRows
    .filter((h) => {
      const acc = payByHotel.get(h.id);
      return !acc || !acc.access_token_secret_id;
    })
    .map((h) => h.name);
  const sinClave = hotelRows
    .filter((h) => {
      const acc = payByHotel.get(h.id);
      return acc?.access_token_secret_id && !acc.webhook_secret_secret_id;
    })
    .map((h) => h.name);
  const sinSitio = hotelRows.filter((h) => !h.published).map((h) => h.name);

  return (
    <div className="space-y-8">
      <PageHeader
        title="Resumen"
        description="Estado general de la plataforma tuhotel. Solo cantidades y estados: sin datos personales de huéspedes."
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Hoteles activos" value={String(active)} />
        <StatCard label="Hoteles suspendidos" value={String(suspended)} />
        <StatCard label="Usuarios" value={String(usersCount ?? 0)} />
        <StatCard
          label="Reservas del mes"
          value={String(totalBookingsMonth)}
          hint="Suma de todos los hoteles"
        />
      </div>

      <Card title="Reservas del mes por hotel">
        {hotelRows.length === 0 ? (
          <p className="text-sm text-stone-600">Todavía no hay hoteles.</p>
        ) : (
          <ul className="divide-y divide-stone-100">
            {hotelRows
              .map((h) => ({ name: h.name, id: h.id, n: bookingsByHotel.get(h.id) ?? 0 }))
              .sort((a, b) => b.n - a.n)
              .map((row) => (
                <li
                  key={row.id}
                  className="flex items-center justify-between py-2 text-sm"
                >
                  <Link
                    href={`/admin/hoteles/${row.id}`}
                    className="font-medium text-brand-800 hover:underline"
                  >
                    {row.name}
                  </Link>
                  <span className="text-stone-600">{row.n}</span>
                </li>
              ))}
          </ul>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Cobros sin configurar">
          {sinCobros.length === 0 ? (
            <p className="text-sm text-stone-600">Todos los hoteles tienen token cargado.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {sinCobros.map((n) => (
                <Badge key={n} tone="warning">
                  {n}
                </Badge>
              ))}
            </div>
          )}
        </Card>
        <Card title="Sin clave de webhook">
          {sinClave.length === 0 ? (
            <p className="text-sm text-stone-600">Ningún hotel con cobros está sin clave.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {sinClave.map((n) => (
                <Badge key={n} tone="warning">
                  {n}
                </Badge>
              ))}
            </div>
          )}
        </Card>
        <Card title="Sin sitio publicado">
          {sinSitio.length === 0 ? (
            <p className="text-sm text-stone-600">Todos los hoteles tienen el sitio publicado.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {sinSitio.map((n) => (
                <Badge key={n} tone="neutral">
                  {n}
                </Badge>
              ))}
            </div>
          )}
        </Card>
      </div>

      <p className="text-xs text-stone-500">Hoteles en total: {hotelRows.length}</p>
    </div>
  );
}
