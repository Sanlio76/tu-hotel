/**
 * Guardado automático del borrador del sitio (Paquete 19, Fase A).
 *
 * Lógica pura, sin React: guarda `delayMs` después del último cambio, nunca
 * dos guardados a la vez (si llega un cambio mientras guarda, vuelve a guardar
 * al terminar con el contenido más nuevo) y, si la red falla, reintenta solo.
 * Un rechazo del servidor (por ejemplo, contenido inválido) no se reintenta:
 * se espera al próximo cambio. Nunca publica: solo llama a `save`.
 */

export type AutosaveStatus =
  | { kind: "idle" }
  | { kind: "pending" }
  | { kind: "saving" }
  | { kind: "saved"; at: number }
  | { kind: "offline"; retryInMs: number }
  | { kind: "error"; message: string };

export type SaveOutcome = { ok: true } | { ok: false; error?: string };

export type AutosaveOptions<T> = {
  /** Guarda en el servidor. Si lanza, se toma como falta de conexión. */
  save: (content: T) => Promise<SaveOutcome>;
  onStatus: (status: AutosaveStatus) => void;
  delayMs?: number;
  retryMs?: number;
  now?: () => number;
};

export type Autosave<T> = {
  /** Avisar que hubo un cambio: programa el guardado. */
  notify: (content: T) => void;
  /** Guardar ya lo pendiente (por ejemplo, antes de publicar). */
  flush: () => Promise<void>;
  /** ¿Hay cambios que todavía no llegaron al servidor? */
  hasUnsaved: () => boolean;
  dispose: () => void;
};

export const AUTOSAVE_DELAY_MS = 1500;
export const AUTOSAVE_RETRY_MS = 5000;

export function createAutosave<T>(options: AutosaveOptions<T>): Autosave<T> {
  const delayMs = options.delayMs ?? AUTOSAVE_DELAY_MS;
  const retryMs = options.retryMs ?? AUTOSAVE_RETRY_MS;
  const now = options.now ?? (() => Date.now());

  let latest: T | undefined;
  let hasLatest = false;
  let dirty = false;
  let saving: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;

  function clearTimer() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function schedule(ms: number) {
    clearTimer();
    timer = setTimeout(() => {
      timer = null;
      void run();
    }, ms);
  }

  async function run(): Promise<void> {
    if (disposed || !dirty || !hasLatest) return;
    if (saving) {
      // Termina el guardado en curso; `run` se vuelve a llamar al final.
      return saving;
    }
    const content = latest as T;
    dirty = false;
    options.onStatus({ kind: "saving" });
    saving = (async () => {
      try {
        const result = await options.save(content);
        if (disposed) return;
        if (result.ok) {
          if (!dirty) options.onStatus({ kind: "saved", at: now() });
        } else {
          options.onStatus({ kind: "error", message: result.error ?? "No se pudo guardar." });
        }
      } catch {
        if (disposed) return;
        dirty = true;
        options.onStatus({ kind: "offline", retryInMs: retryMs });
        schedule(retryMs);
      } finally {
        saving = null;
      }
    })();
    await saving;
    // Llegó un cambio mientras se guardaba y no hay reintento programado: guardarlo.
    if (!disposed && dirty && timer === null) {
      options.onStatus({ kind: "pending" });
      schedule(delayMs);
    }
  }

  return {
    notify(content) {
      if (disposed) return;
      latest = content;
      hasLatest = true;
      dirty = true;
      options.onStatus({ kind: "pending" });
      schedule(delayMs);
    },
    async flush() {
      clearTimer();
      if (saving) await saving;
      await run();
    },
    hasUnsaved() {
      return dirty || saving !== null;
    },
    dispose() {
      disposed = true;
      clearTimer();
    },
  };
}

/** Texto del estado de guardado para la barra del editor. */
export function autosaveLabel(status: AutosaveStatus, nowMs: number): string {
  switch (status.kind) {
    case "idle":
      return "Sin cambios";
    case "pending":
      return "Cambios sin guardar";
    case "saving":
      return "Guardando…";
    case "saved": {
      const seconds = Math.max(0, Math.floor((nowMs - status.at) / 1000));
      if (seconds < 5) return "✓ Guardado";
      if (seconds < 60) return `✓ Guardado hace ${seconds} s`;
      const minutes = Math.floor(seconds / 60);
      return `✓ Guardado hace ${minutes} min`;
    }
    case "offline":
      return "Sin conexión: se reintenta";
    case "error":
      return `No se pudo guardar: ${status.message}`;
  }
}
