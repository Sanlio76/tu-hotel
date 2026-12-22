/**
 * Número de habitación como baldosa (Recepción etapa 1): fondo de acento
 * suave, número grande con la fuente de títulos del scope (`--rec-*`).
 * Fuera de un scope con tokens usa los valores de reserva de la etapa.
 */
export function RoomNumber({
  label,
  className = "",
}: {
  label: string;
  className?: string;
}) {
  return (
    <span
      className={`rec-display grid h-[58px] min-w-[58px] shrink-0 place-items-center rounded-[var(--rec-radius-tile,16px)] bg-[var(--rec-accent-soft,#E7EFED)] px-2 text-xl font-extrabold tabular-nums text-[var(--rec-accent,#134E48)] ${className}`}
    >
      {label}
    </span>
  );
}
