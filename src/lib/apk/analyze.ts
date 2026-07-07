import ApkParser from "app-info-parser/src/apk";
import ManifestXmlParser from "app-info-parser/src/xml-parser/manifest";
import { DANGEROUS_PERMISSIONS } from "./mappings";
import type {
  ApkAnalysis,
  ApkComponent,
  ApkDeepLink,
  ApkFinding,
  ApkIntentFilter,
  ApkSignature,
  FindingMapping,
} from "./types";
import type { Severity } from "@/lib/assessments/types";

// Load full manifest (do not ignore components) by subclassing.
class FullApkParser extends ApkParser {
  override _parseManifest(buffer: ArrayBuffer | Uint8Array): unknown {
    return new ManifestXmlParser(buffer, { ignore: [] }).parse();
  }
}

interface RawIntentData {
  scheme?: string;
  host?: string;
  port?: string;
  path?: string;
  pathPrefix?: string;
  pathPattern?: string;
  mimeType?: string;
}
interface RawIntentFilter {
  actions?: Array<{ name: string }>;
  categories?: Array<{ name: string }>;
  data?: RawIntentData[];
  autoVerify?: boolean;
}
interface RawComponent {
  name?: string;
  exported?: boolean;
  permission?: string;
  intentFilters?: RawIntentFilter[];
}
interface RawApplication {
  label?: string;
  icon?: string;
  theme?: string;
  debuggable?: boolean;
  allowBackup?: boolean;
  usesCleartextTraffic?: boolean;
  networkSecurityConfig?: string;
  activities?: RawComponent[];
  services?: RawComponent[];
  receivers?: RawComponent[];
  providers?: RawComponent[];
}
interface RawManifest {
  package?: string;
  versionCode?: number | string;
  versionName?: string;
  compileSdkVersion?: number;
  usesSdk?: { minSdkVersion?: number; targetSdkVersion?: number };
  usesPermissions?: Array<{ name: string }>;
  application?: RawApplication;
}

function isImplicitlyExported(c: RawComponent): boolean {
  if (typeof c.exported === "boolean") return c.exported;
  // Implicit rule: exported=true when at least one intent-filter is present
  return Array.isArray(c.intentFilters) && c.intentFilters.length > 0;
}

function mapComponent(c: RawComponent): ApkComponent {
  return {
    name: c.name ?? "(unnamed)",
    exported: isImplicitlyExported(c),
    permission: c.permission,
    intentFilters: (c.intentFilters ?? []).map<ApkIntentFilter>((f) => ({
      actions: (f.actions ?? []).map((a) => a.name).filter(Boolean),
      categories: (f.categories ?? []).map((a) => a.name).filter(Boolean),
      data: (f.data ?? []).map((d) => ({ ...d })),
    })),
  };
}

function extractDeepLinks(components: ApkComponent[]): ApkDeepLink[] {
  const links: ApkDeepLink[] = [];
  for (const c of components) {
    for (const f of c.intentFilters) {
      const isView = f.actions.includes("android.intent.action.VIEW");
      const isBrowsable = f.categories.includes("android.intent.category.BROWSABLE");
      if (!isView || !isBrowsable) continue;
      for (const d of f.data) {
        if (!d.scheme) continue;
        links.push({
          component: c.name,
          scheme: d.scheme,
          host: d.host,
          path: d.path ?? d.pathPrefix ?? d.pathPattern,
          autoVerify: false,
        });
      }
    }
  }
  return links;
}

async function bufferToUint8(v: ArrayBuffer | Uint8Array | null): Promise<Uint8Array | null> {
  if (!v) return null;
  if (v instanceof Uint8Array) return v;
  return new Uint8Array(v);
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

async function extractSignatures(parser: FullApkParser): Promise<ApkSignature[]> {
  const entries = await parser.getEntries([
    /^META-INF\/[^/]+\.RSA$/i,
    /^META-INF\/[^/]+\.DSA$/i,
    /^META-INF\/[^/]+\.EC$/i,
  ]);
  const out: ApkSignature[] = [];
  for (const [name, buf] of Object.entries(entries)) {
    const bytes = await bufferToUint8(buf);
    if (!bytes) continue;
    const upper = name.toUpperCase();
    const algorithm: ApkSignature["algorithm"] = upper.endsWith(".RSA")
      ? "RSA"
      : upper.endsWith(".DSA")
        ? "DSA"
        : upper.endsWith(".EC")
          ? "EC"
          : "UNKNOWN";
    out.push({
      fileName: name,
      algorithm,
      sha256: await digest(bytes, "SHA-256"),
      sha1: await digest(bytes, "SHA-1"),
      sizeBytes: bytes.byteLength,
    });
  }
  return out;
}

function renderManifestXml(m: RawManifest): string {
  const app = m.application ?? {};
  const perms = (m.usesPermissions ?? [])
    .map((p) => `  <uses-permission android:name="${p.name}" />`)
    .join("\n");
  const comp = (label: string, list: RawComponent[] = []) =>
    list
      .map((c) => {
        const attrs = [
          `android:name="${c.name ?? ""}"`,
          typeof c.exported === "boolean" ? `android:exported="${c.exported}"` : "",
          c.permission ? `android:permission="${c.permission}"` : "",
        ]
          .filter(Boolean)
          .join(" ");
        if (!c.intentFilters || c.intentFilters.length === 0) return `    <${label} ${attrs} />`;
        const filters = c.intentFilters
          .map((f) => {
            const actions = (f.actions ?? [])
              .map((a) => `        <action android:name="${a.name}" />`)
              .join("\n");
            const cats = (f.categories ?? [])
              .map((a) => `        <category android:name="${a.name}" />`)
              .join("\n");
            const data = (f.data ?? [])
              .map(
                (d) =>
                  `        <data ${Object.entries(d)
                    .map(([k, v]) => `android:${k}="${v}"`)
                    .join(" ")} />`,
              )
              .join("\n");
            return `      <intent-filter>\n${[actions, cats, data].filter(Boolean).join("\n")}\n      </intent-filter>`;
          })
          .join("\n");
        return `    <${label} ${attrs}>\n${filters}\n    </${label}>`;
      })
      .join("\n");
  const sdk = m.usesSdk
    ? `  <uses-sdk android:minSdkVersion="${m.usesSdk.minSdkVersion ?? ""}" android:targetSdkVersion="${m.usesSdk.targetSdkVersion ?? ""}" />`
    : "";
  const appAttrs = [
    app.label ? `android:label="${app.label}"` : "",
    typeof app.allowBackup === "boolean" ? `android:allowBackup="${app.allowBackup}"` : "",
    typeof app.debuggable === "boolean" ? `android:debuggable="${app.debuggable}"` : "",
    typeof app.usesCleartextTraffic === "boolean"
      ? `android:usesCleartextTraffic="${app.usesCleartextTraffic}"`
      : "",
    app.networkSecurityConfig ? `android:networkSecurityConfig="${app.networkSecurityConfig}"` : "",
  ]
    .filter(Boolean)
    .join(" ");
  return `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="${m.package ?? ""}"
    android:versionCode="${m.versionCode ?? ""}"
    android:versionName="${m.versionName ?? ""}">
${sdk}
${perms}
  <application ${appAttrs}>
${comp("activity", app.activities)}
${comp("service", app.services)}
${comp("receiver", app.receivers)}
${comp("provider", app.providers)}
  </application>
</manifest>`;
}

// ---------- Findings generation ----------

let counter = 0;
function fid(): string {
  counter += 1;
  return `AF-${Date.now().toString(36)}-${counter}`;
}

function mkFinding(
  title: string,
  severity: Severity,
  description: string,
  evidence: string,
  remediation: string,
  mapping: FindingMapping,
): ApkFinding {
  return { id: fid(), title, severity, description, evidence, remediation, mapping };
}

function generateFindings(a: Omit<ApkAnalysis, "findings">): ApkFinding[] {
  const out: ApkFinding[] = [];

  if (a.application.debuggable) {
    out.push(
      mkFinding(
        "Application is debuggable",
        "HIGH",
        'android:debuggable="true" enables JDWP attachment and arbitrary code inspection at runtime; must never ship in a release build.',
        'AndroidManifest.xml: <application android:debuggable="true">',
        "Remove android:debuggable or set it to false in release builds; rely on debug build variants.",
        {
          masvs: ["MSTG-RESILIENCE-2", "MSTG-CODE-2"],
          owaspMobileTop10: ["M8"],
          cwe: ["CWE-489"],
          mitre: ["T1626"],
        },
      ),
    );
  }

  if (a.application.allowBackup) {
    out.push(
      mkFinding(
        "ADB backup allowed (allowBackup=true)",
        "MEDIUM",
        'android:allowBackup="true" lets adb backup extract private app data on debug-enabled devices, leaking secrets and PII.',
        'AndroidManifest.xml: <application android:allowBackup="true">',
        'Set android:allowBackup="false" or configure a strict backup rules file (android:fullBackupContent).',
        {
          masvs: ["MSTG-STORAGE-8"],
          owaspMobileTop10: ["M9"],
          cwe: ["CWE-921"],
          mitre: ["T1409"],
        },
      ),
    );
  }

  if (a.application.usesCleartextTraffic === true) {
    out.push(
      mkFinding(
        "Cleartext traffic allowed",
        "HIGH",
        'android:usesCleartextTraffic="true" permits plaintext HTTP, exposing session tokens and PII to network attackers.',
        'AndroidManifest.xml: <application android:usesCleartextTraffic="true">',
        'Set to false and enforce HTTPS via a Network Security Configuration with cleartextTrafficPermitted="false".',
        {
          masvs: ["MSTG-NETWORK-2", "MSTG-NETWORK-3"],
          owaspMobileTop10: ["M5"],
          cwe: ["CWE-319"],
          mitre: ["T1439"],
        },
      ),
    );
  }

  if (!a.application.networkSecurityConfig) {
    out.push(
      mkFinding(
        "No Network Security Configuration declared",
        "LOW",
        "Without a networkSecurityConfig the app relies on platform defaults, missing an opportunity to pin certificates and forbid cleartext explicitly.",
        "AndroidManifest.xml: android:networkSecurityConfig attribute missing",
        'Add res/xml/network_security_config.xml with base-config cleartextTrafficPermitted="false" and pin critical hosts.',
        {
          masvs: ["MSTG-NETWORK-3", "MSTG-NETWORK-4"],
          owaspMobileTop10: ["M5"],
          cwe: ["CWE-295"],
          mitre: ["T1521.003"],
        },
      ),
    );
  }

  if (a.targetSdkVersion !== undefined && a.targetSdkVersion < 31) {
    out.push(
      mkFinding(
        `Outdated targetSdkVersion (${a.targetSdkVersion})`,
        "MEDIUM",
        "Targeting an older SDK opts out of platform hardening (scoped storage, runtime permission upgrades, exported defaults).",
        `AndroidManifest.xml: <uses-sdk android:targetSdkVersion="${a.targetSdkVersion}">`,
        "Raise targetSdkVersion to the latest stable Android release and address the associated behavior changes.",
        {
          masvs: ["MSTG-ARCH-8"],
          owaspMobileTop10: ["M8"],
          cwe: ["CWE-1104"],
          mitre: ["T1406"],
        },
      ),
    );
  }

  if (a.minSdkVersion !== undefined && a.minSdkVersion < 24) {
    out.push(
      mkFinding(
        `Low minSdkVersion (${a.minSdkVersion})`,
        "LOW",
        "Supporting Android < 7.0 keeps the app on devices without modern TLS defaults and without user certificate isolation.",
        `AndroidManifest.xml: <uses-sdk android:minSdkVersion="${a.minSdkVersion}">`,
        "Raise minSdkVersion to at least 24 (Android 7.0) unless business requirements dictate otherwise.",
        {
          masvs: ["MSTG-ARCH-8"],
          owaspMobileTop10: ["M8"],
          cwe: ["CWE-1104"],
          mitre: ["T1406"],
        },
      ),
    );
  }

  const flagExported = (list: ApkComponent[], kind: string, mtop: string, mitre: string) => {
    for (const c of list) {
      if (!c.exported) continue;
      if (c.permission) continue;
      out.push(
        mkFinding(
          `Exported ${kind} without permission: ${c.name}`,
          "HIGH",
          `The ${kind} is exposed to other apps with no android:permission guard; any installed app can invoke it.`,
          `AndroidManifest.xml: <${kind} android:name="${c.name}" android:exported="true">`,
          `Restrict with a signature-level android:permission, remove intent-filters, or set android:exported="false".`,
          {
            masvs: ["MSTG-PLATFORM-4", "MSTG-PLATFORM-11"],
            owaspMobileTop10: [mtop],
            cwe: ["CWE-926"],
            mitre: [mitre],
          },
        ),
      );
    }
  };
  flagExported(a.activities, "activity", "M8", "T1626");
  flagExported(a.services, "service", "M8", "T1626");
  flagExported(a.receivers, "receiver", "M8", "T1626");

  for (const p of a.providers) {
    if (p.exported && !p.permission) {
      out.push(
        mkFinding(
          `Exported ContentProvider without permission: ${p.name}`,
          "CRITICAL",
          "An exported provider without permission lets any app read or write the app's stored data.",
          `AndroidManifest.xml: <provider android:name="${p.name}" android:exported="true">`,
          'Set android:exported="false" or require a signature-level android:readPermission/writePermission.',
          {
            masvs: ["MSTG-PLATFORM-4", "MSTG-STORAGE-2"],
            owaspMobileTop10: ["M9"],
            cwe: ["CWE-926"],
            mitre: ["T1409"],
          },
        ),
      );
    }
  }

  if (a.dangerousPermissions.length > 0) {
    out.push(
      mkFinding(
        `Dangerous permissions requested (${a.dangerousPermissions.length})`,
        "MEDIUM",
        `The app requests ${a.dangerousPermissions.length} runtime-dangerous permissions. Each must be justified and consented to at runtime.`,
        a.dangerousPermissions.join(", "),
        "Drop permissions unused by production code paths; request only when the feature is invoked; document justification.",
        {
          masvs: ["MSTG-PLATFORM-1"],
          owaspMobileTop10: ["M6"],
          cwe: ["CWE-250"],
          mitre: ["T1626"],
        },
      ),
    );
  }

  if (a.deepLinks.length > 0) {
    const unverified = a.deepLinks
      .filter((d) => d.scheme === "http" || d.scheme === "https")
      .filter((d) => !d.autoVerify);
    if (unverified.length > 0) {
      out.push(
        mkFinding(
          "Web deep links without android:autoVerify",
          "MEDIUM",
          "http(s) deep links without autoVerify can be hijacked by any other app that declares the same intent-filter.",
          unverified
            .map((d) => `${d.component}: ${d.scheme}://${d.host ?? ""}${d.path ?? ""}`)
            .join("; "),
          'Add android:autoVerify="true" to the intent-filter and publish a valid /.well-known/assetlinks.json.',
          {
            masvs: ["MSTG-PLATFORM-3"],
            owaspMobileTop10: ["M8"],
            cwe: ["CWE-939"],
            mitre: ["T1626"],
          },
        ),
      );
    }
  }

  if (a.signatures.length === 0) {
    out.push(
      mkFinding(
        "APK is not signed (no v1 signature block found)",
        "HIGH",
        "No META-INF/*.RSA|DSA|EC entry was found; the APK may only rely on v2/v3 signatures or be unsigned.",
        "META-INF/ contains no v1 signature file",
        "Sign with APK Signature Scheme v2+ enabled; keep v1 disabled only when minSdkVersion >= 24.",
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

// ---------- Public API ----------

export async function analyzeApk(file: File): Promise<ApkAnalysis> {
  counter = 0;
  const parser = new FullApkParser(file);
  const raw = (await parser.parse()) as RawManifest & {
    application?: RawApplication;
    icon?: string;
  };

  const activities = (raw.application?.activities ?? []).map(mapComponent);
  const services = (raw.application?.services ?? []).map(mapComponent);
  const receivers = (raw.application?.receivers ?? []).map(mapComponent);
  const providers = (raw.application?.providers ?? []).map(mapComponent);
  const deepLinks = extractDeepLinks(activities);

  const permissions = (raw.usesPermissions ?? []).map((p) => p.name).filter(Boolean);
  const dangerousPermissions = permissions.filter((p) => DANGEROUS_PERMISSIONS.has(p));

  const app = raw.application ?? {};
  const analysis: Omit<ApkAnalysis, "findings"> = {
    fileName: file.name,
    fileSize: file.size,
    packageName: raw.package ?? "(unknown)",
    versionName: raw.versionName ?? "(unknown)",
    versionCode: raw.versionCode ?? "(unknown)",
    minSdkVersion: raw.usesSdk?.minSdkVersion,
    targetSdkVersion: raw.usesSdk?.targetSdkVersion,
    compileSdkVersion: raw.compileSdkVersion,
    applicationLabel: typeof app.label === "string" ? app.label : undefined,
    application: {
      debuggable: app.debuggable === true,
      allowBackup: app.allowBackup !== false, // Android default is true
      usesCleartextTraffic:
        typeof app.usesCleartextTraffic === "boolean" ? app.usesCleartextTraffic : null,
      networkSecurityConfig: app.networkSecurityConfig,
      theme: app.theme,
      icon: app.icon,
    },
    permissions,
    dangerousPermissions,
    activities,
    services,
    receivers,
    providers,
    deepLinks,
    signatures: await extractSignatures(parser),
    manifestPreview: renderManifestXml(raw),
  };
  const findings = generateFindings(analysis);
  return { ...analysis, findings };
}
