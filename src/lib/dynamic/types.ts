import type { Severity } from "@/lib/assessments/types";

export type DevicePlatform = "android" | "ios";
export type EmulatorState = "running" | "stopped" | "booting";
export type CheckStatus = "pass" | "fail" | "warn" | "unknown";

export interface DemoDevice {
  id: string;
  name: string;
  platform: DevicePlatform;
  osVersion: string;
  serial: string;
  state: EmulatorState;
  rooted: boolean;
  jailbroken: boolean;
  arch: string;
  battery: number;
  ip: string;
}

export interface RuntimeCheck {
  key: string;
  label: string;
  status: CheckStatus;
  detail: string;
  severity: Severity;
}

export interface HttpTransaction {
  id: string;
  ts: string; // ISO
  method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH";
  scheme: "http" | "https";
  host: string;
  path: string;
  status: number;
  ms: number;
  bytesOut: number;
  bytesIn: number;
  tls?: string;
  notes?: string;
}

export interface ApiEndpoint {
  method: HttpTransaction["method"];
  host: string;
  path: string;
  calls: number;
  avgMs: number;
  authenticated: boolean;
  errorRate: number;
}

export interface ChecklistItem {
  id: string;
  category:
    | "Recon"
    | "Storage"
    | "Network"
    | "Crypto"
    | "Auth"
    | "Platform"
    | "Resilience";
  title: string;
  done: boolean;
  masvs?: string;
}

export interface TimelineEvent {
  ts: string;
  kind: "info" | "action" | "finding" | "evidence";
  message: string;
}

export interface EvidenceItem {
  id: string;
  name: string;
  kind: "screenshot" | "log" | "pcap" | "note";
  capturedAt: string;
  sizeBytes: number;
  summary: string;
}

export interface RuntimeFinding {
  id: string;
  title: string;
  severity: Severity;
  category: string;
  detail: string;
  mitre: string;
  masvs: string;
}

export interface SessionSummary {
  id: string;
  target: string;
  package: string;
  platform: DevicePlatform;
  tester: string;
  startedAt: string;
  status: "Active" | "Paused" | "Completed";
  progress: number; // 0..100
  riskScore: number; // 0..100
}
