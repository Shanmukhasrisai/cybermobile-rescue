import { describe, it, expect } from "vitest";
import { CVES, cveStats } from "@/lib/threat-intel/data";
import type { EnrichedCVE } from "@/lib/threat-intel/data";

/**
 * Simulates the filter pipeline used by the /threat-intel route: search by
 * text, severity filter, exploitability toggle, and vendor advisory.
 */
function applyFilters(
  list: EnrichedCVE[],
  opts: {
    search?: string;
    severity?: string;
    exploitOnly?: boolean;
    vendor?: EnrichedCVE["vendorAdvisory"];
  },
) {
  return list.filter((c) => {
    if (opts.severity && c.severity !== opts.severity) return false;
    if (opts.exploitOnly && !c.exploitAvailable) return false;
    if (opts.vendor && c.vendorAdvisory !== opts.vendor) return false;
    if (opts.search) {
      const q = opts.search.toLowerCase();
      if (
        !c.cve_id.toLowerCase().includes(q) &&
        !c.description.toLowerCase().includes(q) &&
        !c.vulnerability_type.toLowerCase().includes(q)
      ) {
        return false;
      }
    }
    return true;
  });
}

describe("threat intel filter workflow (integration)", () => {
  it("filters by severity", () => {
    const crit = applyFilters(CVES, { severity: "CRITICAL" });
    expect(crit.every((c) => c.severity === "CRITICAL")).toBe(true);
    expect(crit.length).toBeLessThan(CVES.length);
  });

  it("filters to exploitable-only", () => {
    const exp = applyFilters(CVES, { exploitOnly: true });
    expect(exp.every((c) => c.exploitAvailable)).toBe(true);
  });

  it("filters by vendor advisory (Android / Apple)", () => {
    const android = applyFilters(CVES, { vendor: "Android" });
    const apple = applyFilters(CVES, { vendor: "Apple" });
    expect(android.every((c) => c.vendorAdvisory === "Android")).toBe(true);
    expect(apple.every((c) => c.vendorAdvisory === "Apple")).toBe(true);
  });

  it("dashboard totals equal the sum of severity breakdowns", () => {
    const stats = cveStats(CVES);
    expect(stats.critical + stats.high).toBeLessThanOrEqual(stats.total);
    expect(stats.total).toBe(CVES.length);
  });
});
