import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  AUTH_DATA_TABLES,
  authBackupFileName,
  backupFileName,
  isInsideDir,
  libpqEnv,
  parsePgConnectionString,
  redactSecrets,
} from "../../scripts/backup-db";

describe("parsePgConnectionString", () => {
  it("parte host, puerto, usuario, base y contraseña decodificada", () => {
    const parts = parsePgConnectionString(
      "postgresql://postgres.abc:p%40ss%2Fword@aws-0-pooler.example.supabase.com:5432/postgres",
    );
    expect(parts).toEqual({
      host: "aws-0-pooler.example.supabase.com",
      port: "5432",
      user: "postgres.abc",
      database: "postgres",
      password: "p@ss/word",
    });
  });

  it("conserva sslmode si la cadena lo trae y puerto por defecto 5432", () => {
    const parts = parsePgConnectionString("postgresql://u:p@host.local/mibase?sslmode=require");
    expect(parts.port).toBe("5432");
    expect(parts.sslmode).toBe("require");
  });

  it("errores genéricos sin filtrar el valor", () => {
    const raw = "mysql://u:secreto@host/db";
    let message = "";
    try {
      parsePgConnectionString(raw);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain("postgresql://");
    expect(message).not.toContain("secreto");
  });
});

describe("libpqEnv", () => {
  it("la contraseña va por PGPASSWORD y nunca en un argumento; SSL en hosts Supabase", () => {
    const parts = parsePgConnectionString("postgresql://u:pw@x.pooler.supabase.com:5432/postgres");
    const env = libpqEnv(parts, {});
    expect(env.PGPASSWORD).toBe("pw");
    expect(env.PGSSLMODE).toBe("require");
    expect(Object.values(env)).not.toContain("postgresql://u:pw@x.pooler.supabase.com:5432/postgres");
  });

  it("sin SSL forzado para hosts locales", () => {
    const env = libpqEnv(parsePgConnectionString("postgresql://u:p@127.0.0.1:5432/db"), {});
    expect(env.PGSSLMODE).toBeUndefined();
  });
});

describe("backupFileName", () => {
  it("AAAAMMDD-HHMMSS en hora local, con ceros", () => {
    expect(backupFileName(new Date(2026, 11, 5, 3, 4, 5))).toBe("tuhotel-20261205-030405.dump");
  });

  it("el archivo de auth comparte el sello y lleva su propio nombre; tablas mínimas de auth", () => {
    const date = new Date(2026, 11, 5, 3, 4, 5);
    expect(authBackupFileName(date)).toBe("tuhotel-auth-20261205-030405.dump");
    expect(AUTH_DATA_TABLES).toEqual(["auth.users", "auth.identities"]);
  });
});

describe("isInsideDir", () => {
  it("detecta carpetas dentro, el mismo dir y hermanos con prefijo parecido", () => {
    // Rutas relativas con el separador del host: el mismo test corre en Windows y en el CI Linux.
    expect(isInsideDir(path.join("repo", "backups"), "repo")).toBe(true);
    expect(isInsideDir("repo", "repo")).toBe(true);
    expect(isInsideDir("repo-backups", "repo")).toBe(false);
    expect(isInsideDir(path.join("Respaldos", "tuhotel"), "repo")).toBe(false);
  });
});

describe("redactSecrets", () => {
  it("reemplaza la cadena completa y la contraseña", () => {
    const raw = "postgresql://u:topsecret@h/db";
    const out = redactSecrets(`falló con ${raw} y clave topsecret`, [raw, "topsecret"]);
    expect(out).not.toContain("topsecret");
    expect(out).not.toContain("postgresql://");
    expect(out).toContain("***");
  });
});
