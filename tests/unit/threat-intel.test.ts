import { describe, it, expect } from "vitest";
import { CVES, cveStats } from "@/lib/threat-intel/data";

describe("threat-intel/data", () => {
  it("enriches every CVE record with derived fields", () => {
    expect(CVES.length).toBeGreaterThan(0);
    for (const c of CVES) {
      expect(c.cve_id).toMatch(/^CVE-\d{4}-/);
      expect(c.epss).toBeGreaterThanOrEqual(0);
      expect(c.epss).toBeLessThanOrEqual(1);
      expect(typeof c.exploitAvailable).toBe("boolean");
      expect(["Android", "Apple", "Vendor", "Other"]).toContain(c.vendorAdvisory);
    }
  });

  it("cveStats sums correctly on a small subset", () => {
    const s = cveStats(CVES.slice(0, 5));
    expect(s.total).toBe(5);
    expect(s.critical + s.high).toBeLessThanOrEqual(5);
    expect(s.avgCvss).toBeGreaterThan(0);
  });

  it("cveStats handles empty input", () => {
    expect(cveStats([])).toEqual({
      total: 0,
      critical: 0,
      high: 0,
      exploitable: 0,
      highEpss: 0,
      avgCvss: 0,
    });
  });
});
