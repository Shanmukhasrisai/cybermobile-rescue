// Central mapping tables used by the reporting engine.
// Maps OWASP Mobile Top 10 (M1..M10) → MASVS controls, CWE ids, and MITRE Mobile ATT&CK techniques.

export interface MappingRow {
  masvs: string[];
  cwe: string[];
  mitre: string[];
  masvsCategory: string;
}

export const OWASP_MOBILE_TOP_10_NAMES: Record<string, string> = {
  M1: "Improper Credential Usage",
  M2: "Inadequate Supply Chain Security",
  M3: "Insecure Authentication/Authorization",
  M4: "Insufficient Input/Output Validation",
  M5: "Insecure Communication",
  M6: "Inadequate Privacy Controls",
  M7: "Insufficient Binary Protections",
  M8: "Security Misconfiguration",
  M9: "Insecure Data Storage",
  M10: "Insufficient Cryptography",
};

export const CATEGORY_MAP: Record<string, MappingRow> = {
  M1: {
    masvs: ["MASVS-AUTH-1", "MASVS-STORAGE-1"],
    cwe: ["CWE-798", "CWE-522"],
    mitre: ["T1552.001", "T1078"],
    masvsCategory: "MASVS-AUTH",
  },
  M2: {
    masvs: ["MASVS-CODE-2", "MASVS-CODE-4"],
    cwe: ["CWE-1104", "CWE-937"],
    mitre: ["T1195"],
    masvsCategory: "MASVS-CODE",
  },
  M3: {
    masvs: ["MASVS-AUTH-1", "MASVS-AUTH-2", "MASVS-AUTH-3"],
    cwe: ["CWE-287", "CWE-306", "CWE-863"],
    mitre: ["T1078", "T1550"],
    masvsCategory: "MASVS-AUTH",
  },
  M4: {
    masvs: ["MASVS-PLATFORM-2"],
    cwe: ["CWE-20", "CWE-79", "CWE-89"],
    mitre: ["T1059"],
    masvsCategory: "MASVS-PLATFORM",
  },
  M5: {
    masvs: ["MASVS-NETWORK-1", "MASVS-NETWORK-2"],
    cwe: ["CWE-295", "CWE-319", "CWE-327"],
    mitre: ["T1040", "T1557"],
    masvsCategory: "MASVS-NETWORK",
  },
  M6: {
    masvs: ["MASVS-PRIVACY-1", "MASVS-PRIVACY-2", "MASVS-PRIVACY-3"],
    cwe: ["CWE-200", "CWE-359"],
    mitre: ["T1430", "T1636"],
    masvsCategory: "MASVS-PRIVACY",
  },
  M7: {
    masvs: ["MASVS-RESILIENCE-1", "MASVS-RESILIENCE-2", "MASVS-RESILIENCE-3"],
    cwe: ["CWE-693"],
    mitre: ["T1406", "T1631"],
    masvsCategory: "MASVS-RESILIENCE",
  },
  M8: {
    masvs: ["MASVS-PLATFORM-1", "MASVS-PLATFORM-3"],
    cwe: ["CWE-16", "CWE-1188"],
    mitre: ["T1626"],
    masvsCategory: "MASVS-PLATFORM",
  },
  M9: {
    masvs: ["MASVS-STORAGE-1", "MASVS-STORAGE-2"],
    cwe: ["CWE-312", "CWE-311"],
    mitre: ["T1409"],
    masvsCategory: "MASVS-STORAGE",
  },
  M10: {
    masvs: ["MASVS-CRYPTO-1", "MASVS-CRYPTO-2"],
    cwe: ["CWE-327", "CWE-326", "CWE-330"],
    mitre: ["T1600"],
    masvsCategory: "MASVS-CRYPTO",
  },
};

export const MASVS_CATEGORIES = [
  "MASVS-STORAGE",
  "MASVS-CRYPTO",
  "MASVS-AUTH",
  "MASVS-NETWORK",
  "MASVS-PLATFORM",
  "MASVS-CODE",
  "MASVS-RESILIENCE",
  "MASVS-PRIVACY",
] as const;

export function mappingFor(category: string): MappingRow {
  return (
    CATEGORY_MAP[category] ?? {
      masvs: [],
      cwe: [],
      mitre: [],
      masvsCategory: "MASVS-PLATFORM",
    }
  );
}

// Rough CVSS estimate from severity (base score midpoints), used when no CVSS provided.
export function severityToCvss(sev: string): number {
  switch (sev) {
    case "CRITICAL":
      return 9.5;
    case "HIGH":
      return 7.8;
    case "MEDIUM":
      return 5.5;
    case "LOW":
      return 3.1;
    default:
      return 0.5;
  }
}

// Recommendation catalog keyed by top-10 category.
export const RECOMMENDATIONS: Record<string, string> = {
  M1: "Move credentials out of source and shared preferences. Use Android Keystore / iOS Keychain and rotate on compromise.",
  M2: "Adopt SBOM generation, dependency pinning, and automated CVE scanning (OWASP dep-check, Snyk, or GitHub Advanced Security).",
  M3: "Enforce server-side authorization on every endpoint, rotate session tokens, and require MFA on privileged flows.",
  M4: "Validate and canonicalize all input at trust boundaries; use parameterized queries and output encoding.",
  M5: "Enforce TLS 1.2+, disable cleartext traffic, and pin certificates or public keys where feasible.",
  M6: "Minimize collected PII, add privacy manifests, and expose granular runtime consent for sensitive permissions.",
  M7: "Apply obfuscation (R8/ProGuard, Swift stripping), enable RASP, and detect root/jailbreak and debuggers.",
  M8: "Ship release builds with debuggable=false, allowBackup=false, no exported test components, and hardened NSC/ATS.",
  M9: "Encrypt sensitive data at rest with hardware-backed keys; avoid plaintext files, SharedPreferences, and UserDefaults.",
  M10: "Replace deprecated ciphers (MD5, SHA-1, DES, RC4, ECB) with AES-GCM, SHA-256+, and platform crypto APIs.",
};
