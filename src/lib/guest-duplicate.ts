import type { SupabaseClient } from "@supabase/supabase-js";

export type GuestIdentityInput = {
  fullName?: string | null;
  email?: string | null;
  phone?: string | null;
};

export type GuestMatchCandidate = {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  document: string | null;
};

export type PossibleDuplicate = GuestMatchCandidate & {
  reasons: string[];
};

/** " Leonel  López " -> "leonel lopez" (sin acentos, minúsculas, espacios simples). */
export function normalizeGuestName(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeGuestEmail(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

export function normalizePhoneDigits(value: string | null | undefined): string {
  return (value ?? "").replace(/\D+/g, "");
}

function phonesMatch(a: string, b: string): boolean {
  const da = normalizePhoneDigits(a);
  const db = normalizePhoneDigits(b);
  if (da.length < 8 || db.length < 8) return false;
  return da === db || da.endsWith(db) || db.endsWith(da);
}

/**
 * Motivos por los que una ficha existente podría ser la misma persona que los
 * datos cargados, teniendo un email DISTINTO. Si el email ya coincide, no es
 * un posible duplicado: esa vía la resuelve la deduplicación por email (D-132).
 */
export function guestMatchReasons(
  candidate: GuestMatchCandidate,
  input: GuestIdentityInput,
): string[] {
  const inputEmail = normalizeGuestEmail(input.email);
  if (inputEmail && inputEmail === normalizeGuestEmail(candidate.email)) {
    return [];
  }

  const reasons: string[] = [];
  const candidateName = normalizeGuestName(candidate.full_name);
  const inputName = normalizeGuestName(input.fullName);
  if (candidateName && inputName && candidateName === inputName) {
    reasons.push("mismo nombre");
  }
  if (input.phone && candidate.phone && phonesMatch(input.phone, candidate.phone)) {
    reasons.push("mismo teléfono");
  }
  return reasons;
}

/**
 * Busca fichas del hotel que podrían ser la misma persona con otro email
 * (mismo nombre normalizado o mismo teléfono). Solo para uso del panel:
 * nunca se expone en formularios públicos.
 */
export async function findPossibleDuplicates(
  supabase: SupabaseClient,
  hotelId: string,
  input: GuestIdentityInput,
  limit = 3,
): Promise<PossibleDuplicate[]> {
  const { data } = await supabase
    .from("guests")
    .select("id, full_name, email, phone, document")
    .eq("hotel_id", hotelId);

  const candidates = (data ?? []) as unknown as GuestMatchCandidate[];
  return candidates
    .map((candidate) => ({
      ...candidate,
      reasons: guestMatchReasons(candidate, input),
    }))
    .filter((candidate) => candidate.reasons.length > 0)
    .sort((a, b) => {
      if (b.reasons.length !== a.reasons.length) {
        return b.reasons.length - a.reasons.length;
      }
      return a.full_name.localeCompare(b.full_name, "es");
    })
    .slice(0, limit);
}
