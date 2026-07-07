import { describe, it, expect } from "vitest";
import { computeRiskScore } from "@/lib/assessments/store";
import type { Finding, Severity } from "@/lib/assessments/types";
import { SEVERITY_WEIGHT } from "@/lib/assessments/types";

function mkFinding(severity: Severity, id: string = severity): Finding {
  return {
    id,
    title: "t",
    severity,
    category: "M1",
    description: "",
    remediation: "",
    location: "",
    createdAt: new Date().toISOString(),
  };
}

describe("computeRiskScore", () => {
  it("returns 0 / None for empty findings", () => {
    expect(computeRiskScore([])).toEqual({ score: 0, band: "None" });
  });

  it("clamps score at 100 (Critical)", () => {
    const many = Array.from({ length: 20 }, (_, i) => mkFinding("CRITICAL", `c-${i}`));
    const { score, band } = computeRiskScore(many);
    expect(score).toBe(100);
    expect(band).toBe("Critical");
  });

  it("computes deterministic score from severity weights", () => {
    const findings = [mkFinding("HIGH"), mkFinding("MEDIUM"), mkFinding("LOW")];
    const expected = Math.min(
      100,
      Math.round(
        ((SEVERITY_WEIGHT.HIGH + SEVERITY_WEIGHT.MEDIUM + SEVERITY_WEIGHT.LOW) / 50) * 100,
      ),
    );
    expect(computeRiskScore(findings).score).toBe(expected);
  });

  it("assigns bands across thresholds", () => {
    expect(computeRiskScore([mkFinding("INFO")]).band).toBe("Minimal");
    expect(computeRiskScore([mkFinding("LOW"), mkFinding("LOW")]).band).toMatch(/Low|Minimal/);
    expect(computeRiskScore([mkFinding("CRITICAL")]).band).toMatch(/Low|Medium|High|Critical/);
    // 5 criticals: raw=50 → score=100 → Critical
    const many = Array.from({ length: 5 }, (_, i) => mkFinding("CRITICAL", `x-${i}`));
    expect(computeRiskScore(many).band).toBe("Critical");
  });
});
