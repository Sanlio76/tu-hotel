import { CalendarView, type CalendarSearchParams } from "./calendar-view";

export default async function CalendarPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<CalendarSearchParams>;
}) {
  const { hotelId } = await params;
  return <CalendarView hotelId={hotelId} searchParams={await searchParams} />;
}
