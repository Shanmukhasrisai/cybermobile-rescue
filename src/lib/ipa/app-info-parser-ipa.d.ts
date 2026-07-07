declare module "app-info-parser/src/ipa" {
  export default class IpaParser {
    constructor(file: File | Blob);
    parse(): Promise<Record<string, unknown>>;
    getEntries(
      regexps: RegExp[],
      type?: "buffer" | "blob",
    ): Promise<Record<string, ArrayBuffer | Uint8Array>>;
    getEntry(regex: RegExp, type?: "buffer" | "blob"): Promise<ArrayBuffer | Uint8Array | null>;
  }
}
