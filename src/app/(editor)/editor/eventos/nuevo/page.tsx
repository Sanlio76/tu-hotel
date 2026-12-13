import { requireAgendaEditorPage } from "@/lib/auth/session";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";

import { createEditorDraft } from "../actions";

/**
 * Alta de evento (D-197): solo el título. Crea el borrador y abre el estudio,
 * donde lo demás se guarda solo (municipal publica directo; privado va a revisión).
 */
export default async function NewEditorEventPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await requireAgendaEditorPage();
  const { error } = await searchParams;

  return (
    <div className="mx-auto max-w-lg space-y-6 pt-6">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold text-stone-900">Nuevo evento</h1>
        <p className="text-sm text-stone-600">
          Empezá por el nombre. Después cargás fechas, lugar, fotos y el resto en el estudio, que va
          guardando solo.
        </p>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      <form
        action={createEditorDraft}
        className="space-y-4 rounded-xl border border-stone-200 bg-white p-5 shadow-sm"
      >
        <Field label="Título">
          <input
            name="title"
            required
            minLength={2}
            maxLength={200}
            autoFocus
            className={inputClass}
            placeholder="Fiesta de la patria"
          />
        </Field>
        <Button type="submit">Crear borrador</Button>
      </form>
    </div>
  );
}
