export type AppErrorCode =
  | "CONFIG"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "BAD_REQUEST";

const statusByCode: Record<AppErrorCode, number> = {
  CONFIG: 500,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  BAD_REQUEST: 400,
};

export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly status: number;

  constructor(code: AppErrorCode, message: string) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = statusByCode[code];
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

/**
 * ¿Es un error de permiso denegado? Sirve en el servidor (AppError) y en el
 * boundary de cliente, donde el error llega serializado (name/code/mensaje).
 */
export function isForbiddenAppError(error: unknown): boolean {
  if (isAppError(error)) return error.code === "FORBIDDEN";
  if (error instanceof Error) {
    const e = error as Error & { code?: string };
    if (e.name === "AppError" && e.code === "FORBIDDEN") return true;
    return e.message.startsWith("Permiso insuficiente");
  }
  return false;
}
