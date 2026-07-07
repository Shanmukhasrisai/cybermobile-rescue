export type AssessmentStatus = "Draft" | "Active" | "Review" | "Completed";
export type Platform = "Android" | "iOS" | "Both";
export type Severity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "INFO";

export const SEVERITIES: Severity[] = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFO"];
export const STATUSES: AssessmentStatus[] = ["Draft", "Active", "Review", "Completed"];
export const PLATFORMS: Platform[] = ["Android", "iOS", "Both"];

export const SEVERITY_WEIGHT: Record<Severity, number> = {
  CRITICAL: 10,
  HIGH: 7,
  MEDIUM: 4,
  LOW: 1.5,
  INFO: 0.2,
};

export interface Finding {
  id: string;
  title: string;
  severity: Severity;
  category: string; // e.g. M1..M10
  description: string;
  remediation: string;
  location: string;
  createdAt: string;
}

export interface Evidence {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  addedAt: string;
  dataUrl: string; // base64 (kept small — practical for screenshots / logs)
  note?: string;
}

export interface TimelineEntry {
  id: string;
  at: string;
  actor: string;
  message: string;
}

export interface Note {
  id: string;
  at: string;
  author: string;
  body: string;
}

export interface Assessment {
  id: string;
  name: string;
  target: string;
  platform: Platform;
  packageId?: string;
  version?: string;
  scope?: string;
  tester: string;
  requestedBy?: string;
  status: AssessmentStatus;
  createdAt: string;
  updatedAt: string;
  startDate?: string;
  dueDate?: string;
  findings: Finding[];
  evidence: Evidence[];
  timeline: TimelineEntry[];
  notes: Note[];
}
