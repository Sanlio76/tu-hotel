import { renderSitePage } from "../site-page";

export default async function HotelPagePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; page: string }>;
  searchParams: Promise<{
    checkin?: string;
    checkout?: string;
    error?: string;
    ok?: string;
    code?: string;
    t?: string;
  }>;
}) {
  const { slug, page } = await params;
  return renderSitePage(slug, page, searchParams);
}
