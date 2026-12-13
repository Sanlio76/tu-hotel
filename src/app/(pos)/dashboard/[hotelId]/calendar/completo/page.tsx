import {
  CalendarView,
  type CalendarSearchParams,
} from "@/app/(app)/dashboard/[hotelId]/calendar/calendar-view";

/**
 * Calendario a pantalla completa en pestaña propia (D-200, H27): mismo permiso,
 * mismos datos y mismo aislamiento por hotel que el del panel.
 */
export default async function CalendarFullPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<CalendarSearchParams>;
}) {
  const { hotelId } = await params;
  return (
    <div className="min-h-dvh bg-white">
      <CalendarView hotelId={hotelId} searchParams={await searchParams} full />
    </div>
  );
}
