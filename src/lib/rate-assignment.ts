/**
 * Detección de conflictos al aplicar una tarifa (Paquete 27, paso 1): una
 * habitación o tipo usa UNA sola tarifa; aplicar otra distinta lo reemplaza.
 * Funciones puras para poder probarlas sin base de datos.
 */

export type RateAssignmentItem = {
  id: string;
  label: string;
  kind: "room" | "category";
  /** Tarifa que usa HOY (efectiva para habitaciones) o null si no tiene. */
  currentRateId: string | null;
  currentRateName: string | null;
};

/** Ítems marcados que ya usan OTRA tarifa distinta a la que se va a aplicar. */
export function findRateConflicts(
  selected: RateAssignmentItem[],
  targetRateId: string,
): RateAssignmentItem[] {
  return selected.filter(
    (item) => item.currentRateId !== null && item.currentRateId !== targetRateId,
  );
}

function joinSpanish(labels: string[]): string {
  if (labels.length <= 1) return labels[0] ?? "";
  if (labels.length === 2) return `${labels[0]} y ${labels[1]}`;
  return `${labels.slice(0, -1).join(", ")} y ${labels[labels.length - 1]}`;
}

/**
 * Texto de confirmación, p. ej.:
 * «La habitación 2 ya usa "Entre semana". Si seguís, pasa a usar "Fin de semana".»
 * Con varios orígenes se agrupa por tarifa y por tipo (habitación/tipo).
 */
export function formatRateConflicts(
  conflicts: RateAssignmentItem[],
  targetRateName: string,
): string {
  const groups = new Map<string, { kind: RateAssignmentItem["kind"]; rateName: string; labels: string[] }>();
  for (const item of conflicts) {
    const key = `${item.kind}:${item.currentRateId ?? ""}:${item.currentRateName ?? ""}`;
    const group = groups.get(key) ?? {
      kind: item.kind,
      rateName: item.currentRateName ?? "otra tarifa",
      labels: [],
    };
    group.labels.push(item.label);
    groups.set(key, group);
  }

  return [...groups.values()]
    .map((group) => {
      const list = joinSpanish(group.labels);
      if (group.kind === "room") {
        return group.labels.length === 1
          ? `La habitación ${list} ya usa “${group.rateName}”. Si seguís, pasa a usar “${targetRateName}”.`
          : `Las habitaciones ${list} ya usan “${group.rateName}”. Si seguís, pasan a usar “${targetRateName}”.`;
      }
      return group.labels.length === 1
        ? `El tipo ${list} ya usa “${group.rateName}”. Si seguís, pasa a usar “${targetRateName}”.`
        : `Los tipos ${list} ya usan “${group.rateName}”. Si seguís, pasan a usar “${targetRateName}”.`;
    })
    .join(" ");
}
