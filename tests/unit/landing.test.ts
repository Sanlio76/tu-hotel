import { describe, expect, it } from "vitest";

import { landingPath } from "@/lib/auth/landing";

describe("landingPath", () => {
  it("lleva cada tipo de cuenta a su inicio", () => {
    expect(landingPath({ is_platform_admin: true, agenda_editor: { active: true } })).toBe("/admin");
    expect(landingPath({ agenda_editor: { active: true } })).toBe("/editor");
    expect(landingPath({ agenda_editor: { active: false } })).toBe("/dashboard");
    expect(landingPath(null)).toBe("/dashboard");
  });
});
