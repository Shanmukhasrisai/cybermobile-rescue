import type { Severity } from "@/lib/assessments/types";
import type { FindingMapping } from "@/lib/apk/types";

export interface IpaUrlType {
  name?: string;
  role?: string;
  schemes: string[];
}

export interface IpaAtsExceptionDomain {
  domain: string;
  allowsInsecureHTTPLoads?: boolean;
  includesSubdomains?: boolean;
  minimumTLSVersion?: string;
  requiresForwardSecrecy?: boolean;
  requiresCertificateTransparency?: boolean;
}

export interface IpaAts {
  allowsArbitraryLoads: boolean;
  allowsArbitraryLoadsInWebContent: boolean;
  allowsArbitraryLoadsForMedia: boolean;
  allowsLocalNetworking: boolean;
  exceptionDomains: IpaAtsExceptionDomain[];
  raw: Record<string, unknown> | null;
}

export interface IpaFramework {
  name: string;
  path: string;
  sizeBytes: number;
}

export interface IpaCertificate {
  index: number;
  sha256: string;
  sha1: string;
  sizeBytes: number;
}

export interface IpaProvisioning {
  present: boolean;
  name?: string;
  appIdName?: string;
  teamName?: string;
  teamIdentifier?: string[];
  uuid?: string;
  creationDate?: string;
  expirationDate?: string;
  expired?: boolean;
  provisionsAllDevices?: boolean;
  provisionedDevices?: string[];
  platform?: string[];
  version?: number;
  entitlements: Record<string, unknown>;
  certificates: IpaCertificate[];
  raw: Record<string, unknown> | null;
}

export interface IpaPrivacyDescription {
  key: string;
  description: string;
}

export interface IpaFinding {
  id: string;
  title: string;
  severity: Severity;
  description: string;
  evidence: string;
  remediation: string;
  mapping: FindingMapping;
}

export interface IpaAnalysis {
  fileName: string;
  fileSize: number;
  bundleName?: string;
  bundleDisplayName?: string;
  bundleIdentifier: string;
  bundleShortVersion: string;
  bundleVersion: string;
  executable?: string;
  minimumOSVersion?: string;
  platformVersion?: string;
  sdkName?: string;
  supportedDevices: string[];
  requiredCapabilities: string[];
  backgroundModes: string[];
  urlTypes: IpaUrlType[];
  privacyDescriptions: IpaPrivacyDescription[];
  ats: IpaAts;
  frameworks: IpaFramework[];
  hasCodeSignature: boolean;
  provisioning: IpaProvisioning;
  infoPlistPreview: string;
  entitlements: Record<string, unknown>;
  findings: IpaFinding[];
  infoPlist: Record<string, unknown>;
}
