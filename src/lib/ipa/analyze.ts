// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore -- app-info-parser ships CJS
import IpaParser from "app-info-parser/src/ipa";
import type {
  IpaAnalysis,
  IpaAts,
  IpaAtsExceptionDomain,
  IpaCertificate,
  IpaFinding,
  IpaFramework,
  IpaPrivacyDescription,
  IpaProvisioning,
  IpaUrlType,
} from "./types";
import type { FindingMapping } from "@/lib/apk/types";
import type { Severity } from "@/lib/assessments/types";

// Ensure a Buffer polyfill exists — bplist-parser (used by app-info-parser) requires it.
async function ensureBuffer(): Promise<void> {
  const g = globalThis as unknown as { Buffer?: unknown };
  if (typeof g.Buffer === "undefined") {
    const mod = (await import("buffer")) as { Buffer: unknown };
    g.Buffer = mod.Buffer;
  }
}

// Minimal record helpers -----------------------------------------------------

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function asString(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}
function asBool(v: unknown, fallback = false): boolean {
  return typeof v === "boolean" ? v : fallback;
}
function asStringArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

// Certificate hashing --------------------------------------------------------

function toUint8(v: unknown): Uint8Array | null {
  if (v instanceof Uint8Array) return v;
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  // Node Buffer polyfill instances are Uint8Array subclasses; also handle {type:'Buffer', data:[]}
  if (
    isRecord(v) &&
    v.type === "Buffer" &&
    Array.isArray((v as { data: unknown }).data)
  ) {
    return new Uint8Array((v as { data: number[] }).data);
  }
  return null;
}

async function digest(bytes: Uint8Array, algo: "SHA-256" | "SHA-1"): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const buf = await crypto.subtle.digest(algo, copy.buffer);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join(":")
    .toUpperCase();
}

// ATS ------------------------------------------------------------------------

function parseAts(info: Record<string, unknown>): IpaAts {
  const raw = isRecord(info.NSAppTransportSecurity) ? info.NSAppTransportSecurity : null;
  const exceptionDomains: IpaAtsExceptionDomain[] = [];
  if (raw && isRecord(raw.NSExceptionDomains)) {
    for (const [domain, val] of Object.entries(raw.NSExceptionDomains)) {
      if (!isRecord(val)) continue;
      exceptionDomains.push({
        domain,
        allowsInsecureHTTPLoads: asBool(val.NSExceptionAllowsInsecureHTTPLoads),
        includesSubdomains: asBool(val.NSIncludesSubdomains),
        minimumTLSVersion: asString(val.NSExceptionMinimumTLSVersion),
        requiresForwardSecrecy: val.NSExceptionRequiresForwardSecrecy === undefined
          ? undefined
          : asBool(val.NSExceptionRequiresForwardSecrecy, true),
        requiresCertificateTransparency: asBool(val.NSRequiresCertificateTransparency),
      });
    }
  }
  return {
    allowsArbitraryLoads: asBool(raw?.NSAllowsArbitraryLoads),
    allowsArbitraryLoadsInWebContent: asBool(raw?.NSAllowsArbitraryLoadsInWebContent),
    allowsArbitraryLoadsForMedia: asBool(raw?.NSAllowsArbitraryLoadsForMedia),
    allowsLocalNetworking: asBool(raw?.NSAllowsLocalNetworking),
    exceptionDomains,
    raw,
  };
}

// URL schemes ----------------------------------------------------------------

function parseUrlTypes(info: Record<string, unknown>): IpaUrlType[] {
  const list = info.CFBundleURLTypes;
  if (!Array.isArray(list)) return [];
  return list
    .filter(isRecord)
    .map((entry) => ({
      name: asString(entry.CFBundleURLName),
      role: asString(entry.CFBundleTypeRole),
      schemes: asStringArray(entry.CFBundleURLSchemes),
    }))
    .filter((u) => u.schemes.length > 0);
}

// Privacy descriptions -------------------------------------------------------

function parsePrivacy(info: Record<string, unknown>): IpaPrivacyDescription[] {
  const out: IpaPrivacyDescription[] = [];
  for (const [k, v] of Object.entries(info)) {
    if (k.startsWith("NS") && k.endsWith("UsageDescription") && typeof v === "string") {
      out.push({ key: k, description: v });
    }
  }
  return out.sort((a, b) => a.key.localeCompare(b.key));
}

// Manifest preview -----------------------------------------------------------

function toPlistXml(info: Record<string, unknown>): string {
  const render = (v: unknown, indent: string): string => {
    if (v === null || v === undefined) return `${indent}<string></string>`;
    if (typeof v === "boolean") return `${indent}<${v ? "true" : "false"}/>`;
    if (typeof v === "number")
      return Number.isInteger(v)
        ? `${indent}<integer>${v}</integer>`
        : `${indent}<real>${v}</real>`;
    if (typeof v === "string")
      return `${indent}<string>${v.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[c] ?? c))}</string>`;
    if (v instanceof Date) return `${indent}<date>${v.toISOString()}</date>`;
    if (toUint8(v)) return `${indent}<data>${toUint8(v)!.byteLength} bytes</data>`;
    if (Array.isArray(v))
      return `${indent}<array>\n${v.map((x) => render(x, indent + "  ")).join("\n")}\n${indent}</array>`;
    if (isRecord(v))
      return `${indent}<dict>\n${Object.entries(v)
        .map(([k, val]) => `${indent}  <key>${k}</key>\n${render(val, indent + "  ")}`)
        .join("\n")}\n${indent}</dict>`;
    return `${indent}<string>${String(v)}</string>`;
  };
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
${render(info, "")}
</plist>`;
}

// Findings -------------------------------------------------------------------

let counter = 0;
function fid(): string {
  counter += 1;
  return `IF-${Date.now().toString(36)}-${counter}`;
}
function mkFinding(
  title: string,
  severity: Severity,
  description: string,
  evidence: string,
  remediation: string,
  mapping: FindingMapping,
): IpaFinding {
  return { id: fid(), title, severity, description, evidence, remediation, mapping };
}

const COMMON_HIJACKABLE_SCHEMES = new Set([
  "app",
  "myapp",
  "test",
  "auth",
  "login",
  "oauth",
  "callback",
  "share",
  "open",
  "web",
  "http",
  "https",
]);

function generateFindings(a: Omit<IpaAnalysis, "findings">): IpaFinding[] {
  const out: IpaFinding[] = [];

  if (a.ats.allowsArbitraryLoads) {
    out.push(
      mkFinding(
        "App Transport Security disabled globally (NSAllowsArbitraryLoads=true)",
        "HIGH",
        "Cleartext HTTP and weak-TLS connections are permitted app-wide, exposing traffic to interception.",
        "Info.plist: NSAppTransportSecurity.NSAllowsArbitraryLoads = true",
        "Remove NSAllowsArbitraryLoads and rely on ATS defaults; use NSExceptionDomains for narrow, justified exceptions only.",
        {
          masvs: ["MSTG-NETWORK-2", "MSTG-NETWORK-3"],
          owaspMobileTop10: ["M5"],
          cwe: ["CWE-319"],
          mitre: ["T1439"],
        },
      ),
    );
  }
  if (a.ats.allowsArbitraryLoadsInWebContent) {
    out.push(
      mkFinding(
        "ATS disabled for WebView content (NSAllowsArbitraryLoadsInWebContent=true)",
        "MEDIUM",
        "WKWebView-loaded content bypasses ATS, permitting HTTP and weak-TLS resources inside the app.",
        "Info.plist: NSAppTransportSecurity.NSAllowsArbitraryLoadsInWebContent = true",
        "Restrict web content to HTTPS origins or configure per-domain ATS exceptions with strict TLS requirements.",
        {
          masvs: ["MSTG-NETWORK-2"],
          owaspMobileTop10: ["M5"],
          cwe: ["CWE-319"],
          mitre: ["T1439"],
        },
      ),
    );
  }
  if (a.ats.allowsLocalNetworking) {
    out.push(
      mkFinding(
        "ATS disabled for local networking (NSAllowsLocalNetworking=true)",
        "LOW",
        "Cleartext traffic to local/private hosts is allowed; confirm no sensitive data traverses the local network in the clear.",
        "Info.plist: NSAppTransportSecurity.NSAllowsLocalNetworking = true",
        "Remove if not required by a local-device integration; document the local hosts that require it.",
        {
          masvs: ["MSTG-NETWORK-1"],
          owaspMobileTop10: ["M5"],
          cwe: ["CWE-319"],
          mitre: ["T1439"],
        },
      ),
    );
  }

  for (const d of a.ats.exceptionDomains) {
    if (d.allowsInsecureHTTPLoads) {
      out.push(
        mkFinding(
          `ATS exception permits cleartext HTTP for ${d.domain}`,
          "HIGH",
          `NSExceptionAllowsInsecureHTTPLoads=true removes TLS for ${d.domain}; traffic to this host is interceptable.`,
          `Info.plist: NSExceptionDomains.${d.domain}.NSExceptionAllowsInsecureHTTPLoads = true`,
          "Serve the endpoint over HTTPS and remove the exception. If unavoidable, restrict scope and document a mitigation plan.",
          {
            masvs: ["MSTG-NETWORK-2", "MSTG-NETWORK-3"],
            owaspMobileTop10: ["M5"],
            cwe: ["CWE-319"],
            mitre: ["T1439"],
          },
        ),
      );
    }
    if (d.minimumTLSVersion && /TLSv1\.(0|1)/i.test(d.minimumTLSVersion)) {
      out.push(
        mkFinding(
          `Weak TLS minimum for ${d.domain} (${d.minimumTLSVersion})`,
          "HIGH",
          "Legacy TLS 1.0/1.1 are deprecated and vulnerable to downgrade and padding-oracle attacks.",
          `Info.plist: NSExceptionDomains.${d.domain}.NSExceptionMinimumTLSVersion = ${d.minimumTLSVersion}`,
          "Raise NSExceptionMinimumTLSVersion to TLSv1.2 or TLSv1.3 and update the server accordingly.",
          {
            masvs: ["MSTG-NETWORK-3"],
            owaspMobileTop10: ["M5"],
            cwe: ["CWE-327"],
            mitre: ["T1521.003"],
          },
        ),
      );
    }
    if (d.requiresForwardSecrecy === false) {
      out.push(
        mkFinding(
          `Forward secrecy disabled for ${d.domain}`,
          "MEDIUM",
          "Disabling NSExceptionRequiresForwardSecrecy allows RSA key-exchange cipher suites; past sessions become decryptable if the server key leaks.",
          `Info.plist: NSExceptionDomains.${d.domain}.NSExceptionRequiresForwardSecrecy = false`,
          "Re-enable forward secrecy and configure the server to prefer ECDHE cipher suites.",
          {
            masvs: ["MSTG-NETWORK-3"],
            owaspMobileTop10: ["M5"],
            cwe: ["CWE-327"],
            mitre: ["T1521.003"],
          },
        ),
      );
    }
  }

  // URL scheme hijacking
  const schemeCounts = new Map<string, number>();
  for (const u of a.urlTypes) for (const s of u.schemes) schemeCounts.set(s, (schemeCounts.get(s) ?? 0) + 1);
  const hijackable = [...schemeCounts.keys()].filter(
    (s) => COMMON_HIJACKABLE_SCHEMES.has(s.toLowerCase()) || s.length <= 3,
  );
  if (hijackable.length > 0) {
    out.push(
      mkFinding(
        "URL scheme(s) prone to hijacking",
        "MEDIUM",
        "Generic or short custom URL schemes can be claimed by malicious apps; a competing installer may intercept deep-link callbacks (e.g. OAuth redirects).",
        `Schemes: ${hijackable.join(", ")}`,
        "Adopt Universal Links (associated domains + apple-app-site-association) instead of custom schemes for sensitive flows; use a unique, reverse-DNS scheme name if a custom scheme is unavoidable.",
        {
          masvs: ["MSTG-PLATFORM-3"],
          owaspMobileTop10: ["M4", "M8"],
          cwe: ["CWE-939"],
          mitre: ["T1626"],
        },
      ),
    );
  }

  // MinimumOSVersion
  const minOs = parseFloat(a.minimumOSVersion ?? "");
  if (!Number.isNaN(minOs) && minOs < 14) {
    out.push(
      mkFinding(
        `Low MinimumOSVersion (${a.minimumOSVersion})`,
        "LOW",
        "Supporting older iOS versions keeps the app on devices without recent platform hardening and cryptographic defaults.",
        `Info.plist: MinimumOSVersion = ${a.minimumOSVersion}`,
        "Raise MinimumOSVersion to a supported major release unless business requirements dictate otherwise.",
        {
          masvs: ["MSTG-ARCH-8"],
          owaspMobileTop10: ["M8"],
          cwe: ["CWE-1104"],
          mitre: ["T1406"],
        },
      ),
    );
  }

  // Entitlements: get-task-allow
  const ent = a.entitlements;
  if (ent["get-task-allow"] === true) {
    out.push(
      mkFinding(
        "Debug entitlement enabled (get-task-allow=true)",
        "HIGH",
        "The binary permits debugger attachment (task_for_pid); this must never ship in a production build.",
        "Entitlements: get-task-allow = true",
        "Rebuild with the Release configuration and a Distribution signing identity so get-task-allow is stripped.",
        {
          masvs: ["MSTG-RESILIENCE-2"],
          owaspMobileTop10: ["M7"],
          cwe: ["CWE-489"],
          mitre: ["T1626"],
        },
      ),
    );
  }
  if (ent["aps-environment"] === "development") {
    out.push(
      mkFinding(
        "Push environment set to development",
        "INFO",
        "The provisioning profile targets APNs sandbox; production push notifications will not be delivered.",
        "Entitlements: aps-environment = development",
        "Re-sign with a Production provisioning profile for App Store or Enterprise distribution.",
        {
          masvs: ["MSTG-ARCH-8"],
          owaspMobileTop10: ["M8"],
          cwe: ["CWE-1188"],
          mitre: ["T1406"],
        },
      ),
    );
  }

  // Provisioning profile lifecycle
  if (a.provisioning.present) {
    if (a.provisioning.expired) {
      out.push(
        mkFinding(
          "Embedded provisioning profile expired",
          "HIGH",
          "Installations that rely on this profile will be rejected once cached signatures are re-validated.",
          `embedded.mobileprovision expired on ${a.provisioning.expirationDate}`,
          "Re-generate the provisioning profile from Apple Developer Portal and re-sign the IPA.",
          {
            masvs: ["MSTG-CODE-1"],
            owaspMobileTop10: ["M7"],
            cwe: ["CWE-324"],
            mitre: ["T1406"],
          },
        ),
      );
    }
    if (a.provisioning.provisionsAllDevices) {
      out.push(
        mkFinding(
          "Enterprise-signed IPA (ProvisionsAllDevices=true)",
          "MEDIUM",
          "The build uses an Enterprise (in-house) distribution profile, bypassing App Store review; ensure distribution is scoped to authorized devices.",
          "embedded.mobileprovision: ProvisionsAllDevices = true",
          "Confirm the Apple Developer Enterprise Program agreement is respected and the profile is not distributed publicly.",
          {
            masvs: ["MSTG-CODE-1"],
            owaspMobileTop10: ["M8"],
            cwe: ["CWE-693"],
            mitre: ["T1406"],
          },
        ),
      );
    }
  }

  if (!a.hasCodeSignature) {
    out.push(
      mkFinding(
        "No _CodeSignature/CodeResources found",
        "HIGH",
        "The bundle appears to be unsigned or has a stripped code signature; iOS will refuse to launch it and integrity guarantees are lost.",
        "Payload/*.app/_CodeSignature/CodeResources not present",
        "Re-sign the IPA with a valid Development or Distribution identity.",
        {
          masvs: ["MSTG-CODE-1"],
          owaspMobileTop10: ["M7"],
          cwe: ["CWE-347"],
          mitre: ["T1444"],
        },
      ),
    );
  }

  return out;
}

// Zip helpers ----------------------------------------------------------------

interface ZipLike {
  getEntries(regexps: RegExp[]): Promise<Record<string, ArrayBuffer | Uint8Array>>;
}

async function listFrameworks(parser: ZipLike): Promise<IpaFramework[]> {
  const entries = await parser.getEntries([
    /Payload\/[^/]+\.app\/Frameworks\/[^/]+\.framework\/Info\.plist$/i,
  ]);
  const out: IpaFramework[] = [];
  for (const [path, buf] of Object.entries(entries)) {
    const bytes = toUint8(buf);
    const match = /Frameworks\/([^/]+)\.framework\//i.exec(path);
    out.push({
      name: match?.[1] ?? path,
      path,
      sizeBytes: bytes?.byteLength ?? 0,
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

async function hasCodeSignature(parser: ZipLike): Promise<boolean> {
  const entries = await parser.getEntries([
    /Payload\/[^/]+\.app\/_CodeSignature\/CodeResources$/i,
  ]);
  return Object.keys(entries).length > 0;
}

async function extractCertificates(raw: unknown): Promise<IpaCertificate[]> {
  const list = isRecord(raw) && Array.isArray(raw.DeveloperCertificates) ? raw.DeveloperCertificates : [];
  const out: IpaCertificate[] = [];
  for (let i = 0; i < list.length; i++) {
    const bytes = toUint8(list[i]);
    if (!bytes) continue;
    out.push({
      index: i,
      sha256: await digest(bytes, "SHA-256"),
      sha1: await digest(bytes, "SHA-1"),
      sizeBytes: bytes.byteLength,
    });
  }
  return out;
}

function extractProvisioning(mp: unknown, certs: IpaCertificate[]): IpaProvisioning {
  if (!isRecord(mp) || Object.keys(mp).length === 0) {
    return { present: false, entitlements: {}, certificates: [], raw: null };
  }
  const exp = mp.ExpirationDate;
  const expIso = exp instanceof Date ? exp.toISOString() : asString(exp);
  const created = mp.CreationDate;
  const createdIso = created instanceof Date ? created.toISOString() : asString(created);
  return {
    present: true,
    name: asString(mp.Name),
    appIdName: asString(mp.AppIDName),
    teamName: asString(mp.TeamName),
    teamIdentifier: asStringArray(mp.TeamIdentifier),
    uuid: asString(mp.UUID),
    creationDate: createdIso,
    expirationDate: expIso,
    expired: expIso ? new Date(expIso).getTime() < Date.now() : undefined,
    provisionsAllDevices: asBool(mp.ProvisionsAllDevices),
    provisionedDevices: asStringArray(mp.ProvisionedDevices),
    platform: asStringArray(mp.Platform),
    version: typeof mp.Version === "number" ? mp.Version : undefined,
    entitlements: isRecord(mp.Entitlements) ? (mp.Entitlements as Record<string, unknown>) : {},
    certificates: certs,
    raw: mp,
  };
}

// Public API -----------------------------------------------------------------

export async function analyzeIpa(file: File): Promise<IpaAnalysis> {
  counter = 0;
  await ensureBuffer();

  const parser = new IpaParser(file) as unknown as ZipLike & { parse: () => Promise<unknown> };
  const parsed = (await parser.parse()) as Record<string, unknown>;

  // Strip the icon (data URL) out of the manifest preview payload.
  const info: Record<string, unknown> = { ...parsed };
  delete info.icon;
  const mobileProvisionRaw = info.mobileProvision;
  delete info.mobileProvision;

  const certificates = await extractCertificates(mobileProvisionRaw);
  const provisioning = extractProvisioning(mobileProvisionRaw, certificates);

  const [frameworks, signed] = await Promise.all([
    listFrameworks(parser),
    hasCodeSignature(parser),
  ]);

  const bundleIdentifier = asString(info.CFBundleIdentifier) ?? "(unknown)";
  const bundleShort = asString(info.CFBundleShortVersionString) ?? "(unknown)";
  const bundleVer = asString(info.CFBundleVersion) ?? "(unknown)";

  const requiredCapabilities = Array.isArray(info.UIRequiredDeviceCapabilities)
    ? info.UIRequiredDeviceCapabilities.filter((x): x is string => typeof x === "string")
    : isRecord(info.UIRequiredDeviceCapabilities)
      ? Object.entries(info.UIRequiredDeviceCapabilities)
          .filter(([, v]) => v === true)
          .map(([k]) => k)
      : [];

  const analysis: Omit<IpaAnalysis, "findings"> = {
    fileName: file.name,
    fileSize: file.size,
    bundleName: asString(info.CFBundleName),
    bundleDisplayName: asString(info.CFBundleDisplayName),
    bundleIdentifier,
    bundleShortVersion: bundleShort,
    bundleVersion: bundleVer,
    executable: asString(info.CFBundleExecutable),
    minimumOSVersion: asString(info.MinimumOSVersion) ?? asString(info.LSMinimumSystemVersion),
    platformVersion: asString(info.DTPlatformVersion),
    sdkName: asString(info.DTSDKName),
    supportedDevices: asStringArray(info.UIDeviceFamily).length
      ? asStringArray(info.UIDeviceFamily)
      : Array.isArray(info.UIDeviceFamily)
        ? info.UIDeviceFamily.map(String)
        : [],
    requiredCapabilities,
    backgroundModes: asStringArray(info.UIBackgroundModes),
    urlTypes: parseUrlTypes(info),
    privacyDescriptions: parsePrivacy(info),
    ats: parseAts(info),
    frameworks,
    hasCodeSignature: signed,
    provisioning,
    infoPlistPreview: toPlistXml(info),
    entitlements: provisioning.entitlements,
    infoPlist: info,
  };

  return { ...analysis, findings: generateFindings(analysis) };
}
