declare module "app-info-parser/src/apk" {
  export default class ApkParser {
    constructor(file: File | Blob);
    parse(): Promise<Record<string, unknown>>;
    getEntries(
      regexps: RegExp[],
      type?: "buffer" | "blob",
    ): Promise<Record<string, ArrayBuffer | Uint8Array>>;
    getEntry(regex: RegExp, type?: "buffer" | "blob"): Promise<ArrayBuffer | Uint8Array | null>;
    _parseManifest(buffer: ArrayBuffer | Uint8Array): unknown;
    _parseResourceMap(buffer: ArrayBuffer | Uint8Array): unknown;
  }
}
declare module "app-info-parser/src/xml-parser/manifest" {
  export default class ManifestXmlParser {
    constructor(buffer: ArrayBuffer | Uint8Array, options?: { ignore?: string[] });
    parse(): Record<string, unknown>;
  }
}
