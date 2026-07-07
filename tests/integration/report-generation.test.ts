import { describe, it, expect } from "vitest";
import { buildReport, toStandaloneHtml } from "@/lib/reports/generate";
import type { Assessment } from "@/lib/assessments/types";

const now = new Date().toISOString();

function mkAssessment(): Assessment {
  return {
    id: "a1",
    name: "Acme Banking App",
    target: "com.acme.banking",
    platform: "Android",
    tester: "Alex",
    status: "Active",
    createdAt: now,
    updatedAt: now,
    findings: [
      {
        id: "f1",
        title: "Hardcoded API key",
        severity: "CRITICAL",
        category: "M1",
        description: "",
        remediation: "Rotate key",
        location: "MainActivity.java:42",
        createdAt: now,
      },
      {
        id: "f2",
        title: "TLS 1.0 accepted",
        severity: "HIGH",
        category: "M5",
        description: "",
        remediation: "",
        location: "",
        createdAt: now,
      },
      {
        id: "f3",
        title: "Verbose logging",
        severity: "LOW",
        category: "M8",
        description: "",
        remediation: "",
        location: "",
        createdAt: now,
      },
    ],
    evidence: [],
    timeline: [],
    notes: [],
  };
}

describe("report generation (integration)", () => {
  it("aggregates severity counts and coverage across frameworks", () => {
    const bundle = buildReport(mkAssessment());
    expect(bundle.sevCounts.CRITICAL).toBe(1);
    expect(bundle.sevCounts.HIGH).toBe(1);
    expect(bundle.sevCounts.LOW).toBe(1);
    expect(bundle.riskScore).toBeGreaterThan(0);
    expect(bundle.riskScore).toBeLessThanOrEqual(100);
    expect(bundle.cvssAverage).toBeGreaterThan(0);
    expect(bundle.masvsCoverage.length).toBeGreaterThan(0);
    expect(bundle.top10Coverage.find((r) => r.id === "M1")?.count).toBe(1);
    expect(bundle.top10Coverage.find((r) => r.id === "M5")?.count).toBe(1);
    expect(bundle.remediationRoadmap[0].priority).toBe(1); // critical first
  });

  it("produces a full standalone HTML document", () => {
    const html = toStandaloneHtml(buildReport(mkAssessment()), {
      organization: "TestOrg",
    });
    expect(html).toContain("<!doctype html>");
    expect(html).toContain("Acme Banking App");
    expect(html).toContain("TestOrg");
    // Executive summary and risk matrix present
    expect(html).toMatch(/Executive Summary/i);
    expect(html).toMatch(/Risk Matrix/i);
  });

  it("handles an assessment with no findings", () => {
    const empty = { ...mkAssessment(), findings: [] };
    const bundle = buildReport(empty);
    expect(bundle.riskScore).toBe(0);
    expect(bundle.riskBand).toBe("None");
    expect(bundle.cvssAverage).toBe(0);
    expect(bundle.cvssHighest).toBe(0);
    expect(bundle.remediationRoadmap).toEqual([]);
  });
});
