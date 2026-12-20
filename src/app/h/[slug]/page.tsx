import { renderSitePage } from "./site-page";

export default async function HotelHomePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    checkin?: string;
    checkout?: string;
    error?: string;
    ok?: string;
    code?: string;
    t?: string;
  }>;
}) {
  const { slug } = await params;
  return renderSitePage(slug, undefined, searchParams);
}
