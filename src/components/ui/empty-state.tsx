import type { ReactNode } from "react";

/** Estado vacío estándar: ícono, título, texto y acción opcional. */
export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-stone-300 bg-white px-6 py-10 text-center">
      {icon ? <div className="text-2xl text-stone-400">{icon}</div> : null}
      <p className="font-medium text-stone-800">{title}</p>
      {description ? (
        <p className="max-w-sm text-sm text-stone-600">{description}</p>
      ) : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
