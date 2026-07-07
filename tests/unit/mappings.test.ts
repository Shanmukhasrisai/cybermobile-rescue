import { describe, it, expect } from "vitest";
import {
  CATEGORY_MAP,
  OWASP_MOBILE_TOP_10_NAMES,
  RECOMMENDATIONS,
  mappingFor,
  severityToCvss,
  MASVS_CATEGORIES,
} from "@/lib/reports/mappings";

describe("reports/mappings", () => {
  it("has a mapping row for every OWASP Mobile Top 10 category", () => {
    for (const id of Object.keys(OWASP_MOBILE_TOP_10_NAMES)) {
      const row = CATEGORY_MAP[id];
      expect(row).toBeDefined();
      expect(row.masvs.length).toBeGreaterThan(0);
      expect(row.cwe.length).toBeGreaterThan(0);
      expect(MASVS_CATEGORIES).toContain(row.masvsCategory as (typeof MASVS_CATEGORIES)[number]);
    }
  });

  it("has a recommendation for every category", () => {
    for (const id of Object.keys(OWASP_MOBILE_TOP_10_NAMES)) {
      expect(RECOMMENDATIONS[id]).toMatch(/./);
    }
  });

  it("mappingFor returns a default row for unknown categories", () => {
    const row = mappingFor("UNKNOWN");
    expect(row.masvs).toEqual([]);
    expect(row.masvsCategory).toBe("MASVS-PLATFORM");
  });

  it("severityToCvss produces descending scores", () => {
    const c = severityToCvss("CRITICAL");
    const h = severityToCvss("HIGH");
    const m = severityToCvss("MEDIUM");
    const l = severityToCvss("LOW");
    const i = severityToCvss("INFO");
    expect(c).toBeGreaterThan(h);
    expect(h).toBeGreaterThan(m);
    expect(m).toBeGreaterThan(l);
    expect(l).toBeGreaterThan(i);
    expect(severityToCvss("nonsense")).toBeLessThan(1);
  });
});
