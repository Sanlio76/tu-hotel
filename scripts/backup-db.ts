/**
 * Respaldo manual de la base (M1/M1b): ejecuta `pg_dump` (formato custom,
 * comprimido) del esquema `public` y —en un archivo aparte, solo datos— de
 * `auth.users`/`auth.identities`, y deja ambos en `BACKUP_DIR`, una carpeta
 * FUERA del repositorio. Solo lectura sobre la base: `pg_dump` no modifica
 * datos. Ambos volcados van a temporales `.tmp` y solo se renombran a su
 * nombre final si los dos salen bien (si uno falla, no queda ningún archivo).
 *
 * Configuración en `.env.local` (nunca versionado, nunca se imprime):
 * - `BACKUP_DATABASE_URL`: cadena `postgresql://` (Session pooler, puerto 5432).
 * - `BACKUP_DIR`: carpeta de destino fuera del repo (se crea si falta).
 * - `PG_BIN_DIR` (opcional): carpeta con `pg_dump` si no está en el PATH.
 *
 * Uso: `npm run db:backup`. Ver `docs/RESPALDOS.md`.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  createReadStream,
  existsSync,
  mkdirSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type PgConnParts = {
  host: string;
  port: string;
  user: string;
  database: string;
  password?: string;
  sslmode?: string;
};

/** Parte una cadena `postgresql://` sin filtrar jamás el valor en errores. */
export function parsePgConnectionString(raw: string): PgConnParts {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error("la cadena de conexión no es una URL válida");
  }
  if (url.protocol !== "postgresql:" && url.protocol !== "postgres:") {
    throw new Error("la cadena de conexión debe empezar con postgresql://");
  }
  const database = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (!url.hostname || !url.username || !database) {
    throw new Error("la cadena de conexión debe incluir host, usuario y base");
  }
  const password = url.password ? decodeURIComponent(url.password) : undefined;
  const sslmode = url.searchParams.get("sslmode") ?? undefined;
  return {
    host: url.hostname,
    port: url.port || "5432",
    user: decodeURIComponent(url.username),
    database,
    ...(password ? { password } : {}),
    ...(sslmode ? { sslmode } : {}),
  };
}

/**
 * Variables libpq para el proceso hijo: la contraseña viaja por entorno
 * (`PGPASSWORD`), nunca en los argumentos ni en la salida.
 */
export function libpqEnv(
  parts: PgConnParts,
  baseEnv: Record<string, string | undefined> = process.env,
): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = { ...baseEnv };
  env.PGHOST = parts.host;
  env.PGPORT = parts.port;
  env.PGUSER = parts.user;
  env.PGDATABASE = parts.database;
  if (parts.password) env.PGPASSWORD = parts.password;
  const sslmode =
    parts.sslmode ??
    (parts.host.includes("supabase.co") || parts.host.includes("supabase.com") ? "require" : undefined);
  if (sslmode) env.PGSSLMODE = sslmode;
  return env;
}

/** Tablas de `auth` que viajan solo-datos (M1b): lo mínimo para restaurar los usuarios con los mismos ids. */
export const AUTH_DATA_TABLES = ["auth.users", "auth.identities"] as const;

function backupStamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const day = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `${day}-${time}`;
}

/** Nombre del archivo de `public`: `tuhotel-AAAAMMDD-HHMMSS.dump` (hora local). */
export function backupFileName(date: Date): string {
  return `tuhotel-${backupStamp(date)}.dump`;
}

/** Nombre del archivo aparte de datos de `auth`: `tuhotel-auth-AAAAMMDD-HHMMSS.dump`. */
export function authBackupFileName(date: Date): string {
  return `tuhotel-auth-${backupStamp(date)}.dump`;
}

/** `true` si `child` está dentro de `parent` (o es `parent` mismo). */
export function isInsideDir(child: string, parent: string): boolean {
  const relative = path.relative(path.resolve(parent), path.resolve(child));
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

/** Saca cualquier secreto (cadena completa o contraseña) de un texto a mostrar. */
export function redactSecrets(text: string, secrets: string[]): string {
  let out = text;
  for (const secret of secrets) {
    if (secret && secret.length >= 4) out = out.split(secret).join("***");
  }
  return out;
}

function fail(message: string, secrets: string[] = []): never {
  console.error(`✗ ${redactSecrets(message, secrets)}`);
  process.exit(1);
}

type RunResult = { code: number | null; stdout: string; stderr: string };

function run(
  command: string,
  args: string[],
  env: Record<string, string | undefined>,
): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env: env as NodeJS.ProcessEnv, windowsHide: true });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr = (stderr + String(chunk)).slice(-8000);
    });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

function resolvePgDump(secrets: string[]): string {
  const dir = (process.env.PG_BIN_DIR ?? "").trim();
  if (!dir) return "pg_dump";
  const file = path.join(dir, process.platform === "win32" ? "pg_dump.exe" : "pg_dump");
  if (!existsSync(file)) {
    fail(
      `PG_BIN_DIR apunta a «${dir}» pero ahí no está pg_dump. Poné la carpeta bin de PostgreSQL o borrá PG_BIN_DIR para usar el PATH.`,
      secrets,
    );
  }
  return file;
}

function sha256File(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(file);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}

/** Vuelca a un archivo temporal; ante cualquier falla lanza un error sin secretos (el llamador limpia). */
async function dumpToTemp(
  pgDump: string,
  args: string[],
  tmpFile: string,
  label: string,
  childEnv: Record<string, string | undefined>,
): Promise<void> {
  const result = await run(pgDump, [...args, `--file=${tmpFile}`], childEnv).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") {
        throw new Error("No se encontró pg_dump en esta PC (ver docs/RESPALDOS.md).");
      }
      throw error;
    },
  );
  if (result.code !== 0) {
    const hint =
      label === "auth"
        ? "\nEl rol de BACKUP_DATABASE_URL no pudo leer auth.users/auth.identities (¿tiene permiso sobre el esquema auth?)."
        : "";
    throw new Error(
      `pg_dump falló al volcar ${label} (código ${result.code}).${hint}\nÚltimo mensaje, sin secretos:\n${result.stderr.trim().slice(-2000)}`,
    );
  }
}

/** Manifiesto JSON al lado del volcado: tamaño + SHA-256, sin ningún dato de la base. */
async function writeManifest(
  file: string,
  version: string,
  extra: Record<string, unknown>,
): Promise<{ size: number; sha256: string }> {
  const { size } = statSync(file);
  const sha256 = await sha256File(file);
  const manifest = {
    archivo: path.basename(file),
    fecha: new Date().toISOString(),
    tamanoBytes: size,
    sha256,
    formato: "pg_dump custom (comprimido)",
    pgDumpVersion: version,
    ...extra,
  };
  writeFileSync(`${file}.json`, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  return { size, sha256 };
}

async function main() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");

  const connRaw = (process.env.BACKUP_DATABASE_URL ?? "").trim();
  if (!connRaw) {
    fail(
      "Falta BACKUP_DATABASE_URL en .env.local (la misma cadena Session pooler que DATABASE_URL). " +
        "Agregala sin commitearla y volvé a correr: npm run db:backup. Ver docs/RESPALDOS.md.",
    );
  }
  const secrets = [connRaw];
  const backupDirRaw = (process.env.BACKUP_DIR ?? "").trim();
  if (!backupDirRaw) {
    fail(
      "Falta BACKUP_DIR en .env.local: la carpeta FUERA del repositorio donde guardar los respaldos " +
        "(ej. BACKUP_DIR=D:\\Respaldos\\tuhotel). Ver docs/RESPALDOS.md.",
      secrets,
    );
  }
  const backupDir = path.resolve(backupDirRaw);
  if (isInsideDir(backupDir, process.cwd())) {
    fail(
      "BACKUP_DIR está dentro del repositorio: los respaldos contienen datos completos y nunca deben versionarse. " +
        "Elegí una carpeta fuera del proyecto.",
      secrets,
    );
  }

  let parts: PgConnParts;
  try {
    parts = parsePgConnectionString(connRaw);
  } catch (error) {
    fail(`BACKUP_DATABASE_URL inválida: ${(error as Error).message}. No se muestra el valor.`, secrets);
  }
  if (parts!.password) secrets.push(parts!.password);
  const childEnv = libpqEnv(parts!, process.env);

  const pgDump = resolvePgDump(secrets);
  let version: string;
  try {
    const result = await run(pgDump, ["--version"], childEnv);
    if (result.code !== 0) throw new Error(result.stderr);
    version = result.stdout.trim();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      fail(
        "No se encontró pg_dump en esta PC. Instalá las herramientas de PostgreSQL (en Windows: winget install PostgreSQL.PostgreSQL.17) " +
          "o definí PG_BIN_DIR con la carpeta bin. Ver docs/RESPALDOS.md.",
        secrets,
      );
    }
    fail(`No se pudo ejecutar pg_dump: ${(error as Error).message}`, secrets);
  }

  mkdirSync(backupDir, { recursive: true });
  const stampNames = { public: backupFileName(new Date()), auth: authBackupFileName(new Date()) };
  let outfile = path.join(backupDir, stampNames.public);
  let authOutfile = path.join(backupDir, stampNames.auth);
  for (let n = 2; existsSync(outfile) || existsSync(authOutfile); n += 1) {
    outfile = outfile.replace(/\.dump$/, `-${n}.dump`);
    authOutfile = authOutfile.replace(/\.dump$/, `-${n}.dump`);
  }
  // Ambos volcados a temporales: recién se renombran a su nombre final si
  // salen bien los dos. Si uno falla no queda ningún archivo a medias.
  const publicTmp = `${outfile}.tmp`;
  const authTmp = `${authOutfile}.tmp`;
  for (const tmp of [publicTmp, authTmp]) {
    if (existsSync(tmp)) unlinkSync(tmp);
  }
  try {
    await dumpToTemp(
      pgDump,
      ["--format=custom", "--schema=public"],
      publicTmp,
      "public",
      childEnv,
    );
    await dumpToTemp(
      pgDump,
      [
        "--format=custom",
        "--data-only",
        ...AUTH_DATA_TABLES.flatMap((table) => ["--table", table]),
      ],
      authTmp,
      "auth",
      childEnv,
    );
  } catch (error) {
    for (const tmp of [publicTmp, authTmp]) {
      if (existsSync(tmp)) unlinkSync(tmp);
    }
    fail(`No se dejó ningún archivo. ${(error as Error).message}`, secrets);
  }
  renameSync(publicTmp, outfile);
  renameSync(authTmp, authOutfile);

  const pub = await writeManifest(outfile, version, {
    esquemasIncluidos: ["public"],
    authArchivo: path.basename(authOutfile),
    nota: "El esquema public completo. Los usuarios de auth van en el archivo aparte. No incluye archivos del Storage. Ver docs/RESPALDOS.md.",
  });
  const auth = await writeManifest(authOutfile, version, {
    modo: "solo datos",
    tablasIncluidas: [...AUTH_DATA_TABLES],
    advertencia:
      "SENSIBLE: contiene hashes de contraseñas y datos personales. Guardarlo cifrado; no subirlo a ningún sitio público ni compartirlo.",
    nota: "No incluye MFA (auth.mfa_*), sesiones ni archivos del Storage. Restaurar ANTES que public. Ver docs/RESPALDOS.md.",
  });

  console.log(`✓ Respaldo listo: ${outfile}`);
  console.log(`  Tamaño: ${(pub.size / 1024 / 1024).toFixed(2)} MB · SHA-256: ${pub.sha256}`);
  console.log(`✓ Auth listo (solo datos): ${authOutfile}`);
  console.log(`  Tamaño: ${(auth.size / 1024 / 1024).toFixed(2)} MB · SHA-256: ${auth.sha256}`);
  console.log(
    "⚠ ARCHIVO AUTH SENSIBLE: contiene hashes de contraseñas y datos personales. " +
      "Guardalo cifrado, no lo subas a ningún sitio público ni lo compartas.",
  );
  console.log(`  Detalle: ${outfile}.json · ${authOutfile}.json`);
}

const isMain =
  Boolean(process.argv[1]) && fileURLToPath(import.meta.url) === path.resolve(process.argv[1] ?? "");
if (isMain) {
  main().catch((error) => {
    console.error(`✗ Respaldo falló: ${(error as Error).message}`);
    process.exit(1);
  });
}
