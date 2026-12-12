export type PageParams = {
  page: number;
  pageSize: number;
  from: number;
  to: number;
};

/** Lee ?page= (1-based) y devuelve el rango [from, to) para consultas con .range(). */
export function parsePagination(
  params: Record<string, string | string[] | undefined>,
  pageSize = 25,
): PageParams {
  const raw = Array.isArray(params.page) ? params.page[0] : params.page;
  const page = Math.max(1, Math.trunc(Number(raw ?? "1")) || 1);
  const from = (page - 1) * pageSize;
  return { page, pageSize, from, to: from + pageSize };
}

export function totalPagesFor(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}

export function sanitizeIlike(raw: string): string {
  return raw.replace(/[%(),\\]/g, "").replace(/_/g, "\\_").trim();
}
