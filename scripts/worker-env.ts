/**
 * Quita del artefacto del Worker las variables que no deben viajar embebidas.
 *
 * OpenNext copia a `.open-next/cloudflare/next-env.mjs` todas las variables de
 * los archivos `.env*` del proyecto (incluido `.env.local`). Ese archivo termina
 * dentro del bundle que se publica, así que un secreto de servidor quedaría
 * legible en el Worker. Las variables públicas (`NEXT_PUBLIC_*`) sí deben quedar
 * embebidas porque las usa el navegador.
 *
 * En runtime, Cloudflare antepone sus `vars` y secrets (`process.env[key] ??=`
 * en `init.js` del adapter), por eso las variables saneadas se cargan con
 * `wrangler secret put` (producción) o `.dev.vars` (local).
 *
 * Uso:
 *   tsx scripts/worker-env.ts           # sanea el build y resume lo quitado
 *   tsx scripts/worker-env.ts --check   # falla si quedó algún secreto embebido
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const WORKER_ENV_PATH = path.join(process.cwd(), ".open-next", "cloudflare", "next-env.mjs");

export type EnvMode = "production" | "development" | "test";

export type EnvModule = Record<EnvMode, Record<string, string>>;

export type RemovedVar = { mode: EnvMode; key: string };

/** Variables de servidor que nunca deben quedar embebidas, aunque no sigan un patrón. */
const EXPLICIT_SENSITIVE_VARS = [
  "DATABASE_URL",
  "PLATFORM_MP_ACCESS_TOKEN",
  "PLATFORM_MP_WEBHOOK_SECRET",
];

/** Sufijos típicos de credenciales. */
const SENSITIVE_SUFFIXES = [
  "_SECRET",
  "_SECRET_KEY",
  "_PASSWORD",
  "_TOKEN",
  "_API_KEY",
  "_SERVICE_ROLE_KEY",
  "_PRIVATE_KEY",
];

const MODES: EnvMode[] = ["production", "development", "test"];
const MODULE_LINE = /^export const (production|development|test) = (\{.*\});$/;

/**
 * Indica si una variable debe quitarse del bundle del Worker.
 * Las `NEXT_PUBLIC_*` son públicas por definición y se conservan.
 */
export function isSensitiveWorkerVar(name: string): boolean {
  if (name.startsWith("NEXT_PUBLIC_")) return false;
  if (EXPLICIT_SENSITIVE_VARS.includes(name)) return true;
  return SENSITIVE_SUFFIXES.some((suffix) => name.endsWith(suffix));
}

/** Lee el módulo generado por OpenNext (`export const <modo> = {...};`). */
export function parseWorkerEnvModule(source: string): EnvModule {
  const modes: EnvModule = { production: {}, development: {}, test: {} };

  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const match = MODULE_LINE.exec(line);
    if (!match) {
      throw new Error(`Línea inesperada en next-env.mjs: ${line.slice(0, 120)}`);
    }

    const mode = match[1] as EnvMode;
    const parsed = JSON.parse(match[2]) as unknown;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new Error(`El modo "${mode}" no contiene un objeto de variables.`);
    }
    modes[mode] = parsed as Record<string, string>;
  }

  return modes;
}

/** Reconstruye el módulo en el mismo formato que genera el adapter. */
export function serialiseWorkerEnvModule(modes: EnvModule): string {
  return MODES.map((mode) => `export const ${mode} = ${JSON.stringify(modes[mode])};\n`).join("");
}

/** Quita las variables sensibles de todos los modos. */
export function sanitizeWorkerEnvModule(source: string): { source: string; removed: RemovedVar[] } {
  const modes = parseWorkerEnvModule(source);
  const removed: RemovedVar[] = [];

  for (const mode of MODES) {
    for (const key of Object.keys(modes[mode])) {
      if (isSensitiveWorkerVar(key)) {
        delete modes[mode][key];
        removed.push({ mode, key });
      }
    }
  }

  return { source: serialiseWorkerEnvModule(modes), removed };
}

/** Nombres de variables sensibles que siguen presentes en el módulo. */
export function findLeakedWorkerVars(source: string): string[] {
  const modes = parseWorkerEnvModule(source);
  const leaked = new Set<string>();

  for (const mode of MODES) {
    for (const key of Object.keys(modes[mode])) {
      if (isSensitiveWorkerVar(key)) leaked.add(key);
    }
  }

  return [...leaked].sort();
}

/** Problemas de hardening cuando APP_ENV=production (vacío fuera de producción). */
export function productionEnvProblems(
  env: Record<string, string | undefined>,
): string[] {
  if ((env.APP_ENV ?? "").trim() !== "production") return [];

  const problems: string[] = [];
  if ((env.MFA_ENFORCEMENT_ENABLED ?? "").trim() !== "true") {
    problems.push('MFA_ENFORCEMENT_ENABLED debe ser "true" en producción');
  }
  if (!(env.SENTRY_DSN ?? "").trim()) {
    problems.push("SENTRY_DSN falta en producción");
  }
  return problems;
}

function main(): void {
  const checkOnly = process.argv.includes("--check");
  const target = WORKER_ENV_PATH;

  if (!existsSync(target)) {
    console.error(`No existe ${target}. Ejecutá primero la build de OpenNext.`);
    process.exitCode = 1;
    return;
  }

  const source = readFileSync(target, "utf8");

  if (checkOnly) {
    if (existsSync(".env.local")) {
      try {
        process.loadEnvFile(".env.local");
      } catch {
        // Sin .env.local se usan solo las variables del entorno del proceso.
      }
    }
    const leaked = findLeakedWorkerVars(source);
    const prodProblems = productionEnvProblems(process.env);
    if (leaked.length > 0) {
      console.error(`Secretos embebidos en el Worker: ${leaked.join(", ")}`);
      console.error("Ejecutá `tsx scripts/worker-env.ts` antes de desplegar.");
    }
    for (const problem of prodProblems) {
      console.error(`Producción: ${problem}.`);
    }
    if (leaked.length > 0 || prodProblems.length > 0) {
      process.exitCode = 1;
      return;
    }
    console.log("OK: no hay secretos embebidos en el Worker.");
    return;
  }

  const { source: clean, removed } = sanitizeWorkerEnvModule(source);
  writeFileSync(target, clean, "utf8");

  if (removed.length === 0) {
    console.log("Sin cambios: no había variables sensibles embebidas.");
    return;
  }

  const summary = [...new Set(removed.map((item) => item.key))].sort().join(", ");
  console.log(`Quitadas ${removed.length} entradas sensibles (${summary}).`);
  console.log("Cargalas como secrets del Worker: `wrangler secret put <NOMBRE>`.");
}

const entryPoint = process.argv[1] ? path.resolve(process.argv[1]).toLowerCase() : "";
const thisFile = fileURLToPath(import.meta.url).toLowerCase();

if (entryPoint === thisFile) {
  main();
}
