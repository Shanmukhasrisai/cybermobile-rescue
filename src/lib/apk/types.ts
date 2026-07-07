import type { Severity } from "@/lib/assessments/types";

export interface ApkComponent {
  name: string;
  exported: boolean;
  permission?: string;
  intentFilters: ApkIntentFilter[];
}

export interface ApkIntentFilter {
  actions: string[];
  categories: string[];
  data: Array<{
    scheme?: string;
    host?: string;
    port?: string;
    path?: string;
    pathPrefix?: string;
    pathPattern?: string;
    mimeType?: string;
  }>;
}

export interface ApkDeepLink {
  component: string;
  scheme: string;
  host?: string;
  path?: string;
  autoVerify: boolean;
}

export interface ApkSignature {
  fileName: string;
  algorithm: "RSA" | "DSA" | "EC" | "UNKNOWN";
  sha256: string;
  sha1: string;
  sizeBytes: number;
}

export interface ApkAnalysis {
  fileName: string;
  fileSize: number;
  packageName: string;
  versionName: string;
  versionCode: number | string;
  minSdkVersion?: number;
  targetSdkVersion?: number;
  compileSdkVersion?: number;
  applicationLabel?: string;
  application: {
    debuggable: boolean;
    allowBackup: boolean;
    usesCleartextTraffic: boolean | null; // null = not set
    networkSecurityConfig?: string;
    theme?: string;
    icon?: string;
  };
  permissions: string[];
  dangerousPermissions: string[];
  activities: ApkComponent[];
  services: ApkComponent[];
  receivers: ApkComponent[];
  providers: ApkComponent[];
  deepLinks: ApkDeepLink[];
  signatures: ApkSignature[];
  manifestPreview: string;
  findings: ApkFinding[];
}

export interface FindingMapping {
  masvs: string[]; // e.g. MSTG-STORAGE-1
  owaspMobileTop10: string[]; // e.g. M4
  cwe: string[]; // e.g. CWE-919
  mitre: string[]; // e.g. T1626
}

export interface ApkFinding {
  id: string;
  title: string;
  severity: Severity;
  description: string;
  evidence: string;
  remediation: string;
  mapping: FindingMapping;
}
