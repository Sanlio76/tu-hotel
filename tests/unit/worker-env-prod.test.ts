import { describe, expect, it } from "vitest";

import { productionEnvProblems } from "../../scripts/worker-env";

describe("productionEnvProblems", () => {
  it("no exige nada fuera de producción", () => {
    expect(productionEnvProblems({ APP_ENV: "staging" })).toEqual([]);
    expect(productionEnvProblems({})).toEqual([]);
  });

  it("en producción exige MFA activo y SENTRY_DSN", () => {
    const problems = productionEnvProblems({ APP_ENV: "production" });
    expect(problems).toHaveLength(2);
    expect(problems[0]).toContain("MFA_ENFORCEMENT_ENABLED");
    expect(problems[1]).toContain("SENTRY_DSN");
  });

  it("pasa con MFA=true y DSN presente", () => {
    expect(
      productionEnvProblems({
        APP_ENV: "production",
        MFA_ENFORCEMENT_ENABLED: "true",
        SENTRY_DSN: "https://abc@example.com/1",
      }),
    ).toEqual([]);
  });

  it("MFA en otro valor cuenta como problema", () => {
    expect(
      productionEnvProblems({
        APP_ENV: "production",
        MFA_ENFORCEMENT_ENABLED: "false",
        SENTRY_DSN: "https://abc@example.com/1",
      }),
    ).toHaveLength(1);
  });
});
