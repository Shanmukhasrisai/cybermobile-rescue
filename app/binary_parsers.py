from __future__ import annotations

import plistlib
import struct
import zipfile
from datetime import date, datetime
from pathlib import Path
from typing import Any

DANGEROUS_ANDROID_PERMISSIONS = {
    "android.permission.READ_SMS",
    "android.permission.SEND_SMS",
    "android.permission.RECORD_AUDIO",
    "android.permission.CAMERA",
    "android.permission.ACCESS_FINE_LOCATION",
    "android.permission.READ_CONTACTS",
    "android.permission.READ_EXTERNAL_STORAGE",
}


def analyze_apk(path: Path) -> dict[str, Any]:
    from androguard.core.apk import APK

    apk = APK(str(path))
    permissions = sorted(set(apk.get_permissions()))
    target_sdk = apk.get_target_sdk_version()
    debuggable = apk.get_attribute_value("application", "debuggable") == "true"
    allow_backup = apk.get_attribute_value("application", "allowBackup") != "false"
    exported = []
    manifest = apk.get_android_manifest_xml()
    android_name = "{http://schemas.android.com/apk/res/android}name"
    android_exported = "{http://schemas.android.com/apk/res/android}exported"
    android_permission = "{http://schemas.android.com/apk/res/android}permission"
    for kind in ("activity", "service", "receiver", "provider"):
        for component in manifest.iter(kind):
            exported_value = component.attrib.get(android_exported)
            has_intent_filter = component.find("intent-filter") is not None
            if exported_value == "true" or (exported_value is None and has_intent_filter):
                exported.append(
                    {
                        "type": kind,
                        "name": component.attrib.get(android_name, "unknown"),
                        "permission": component.attrib.get(android_permission),
                    }
                )
    checks = [
        {
            "name": "Android debuggable flag",
            "status": "fail" if debuggable else "pass",
            "severity": "high" if debuggable else "info",
            "category": "MASVS-RESILIENCE",
            "details": "Application permits debugger attachment."
            if debuggable
            else "Debugging is disabled.",
        },
        {
            "name": "Android backup policy",
            "status": "fail" if allow_backup else "pass",
            "severity": "med" if allow_backup else "info",
            "category": "MASVS-STORAGE",
            "details": "Application data may be included in backups."
            if allow_backup
            else "Backups are disabled.",
        },
        {
            "name": "Target SDK currency",
            "status": "fail"
            if target_sdk and target_sdk.isdigit() and int(target_sdk) < 26
            else "pass",
            "severity": "med",
            "category": "MASVS-CODE",
            "details": f"Target SDK: {target_sdk or 'unknown'}",
        },
        {
            "name": "Exported component review",
            "status": "review" if exported else "pass",
            "severity": "low",
            "category": "MASVS-PLATFORM",
            "details": f"{len(exported)} exported components require authorization review.",
        },
        {
            "name": "Dangerous permission review",
            "status": "review"
            if DANGEROUS_ANDROID_PERMISSIONS.intersection(permissions)
            else "pass",
            "severity": "low",
            "category": "MASVS-PRIVACY",
            "details": f"{len(DANGEROUS_ANDROID_PERMISSIONS.intersection(permissions))} dangerous permissions declared.",
        },
    ]
    return {
        "package_name": apk.get_package(),
        "app_name": apk.get_app_name(),
        "version_name": apk.get_androidversion_name(),
        "min_sdk": apk.get_min_sdk_version(),
        "target_sdk": target_sdk,
        "debuggable": debuggable,
        "allow_backup": allow_backup,
        "permissions": permissions,
        "exported_components": exported,
        "security_checks": checks,
        "plist": {},
        "entitlements": {},
        "ats": {},
        "url_schemes": [],
        "binary_checks": {},
    }


def _json_value(value: Any) -> Any:
    if isinstance(value, dict):
        return {str(key): _json_value(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_json_value(item) for item in value]
    if isinstance(value, bytes):
        return value.hex()
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    return str(value)


def _macho_checks(data: bytes) -> dict[str, Any]:
    if len(data) < 28:
        return {"format": "unavailable"}
    offset = 0
    endian = "<"
    magic = struct.unpack_from(">I", data, 0)[0]
    if magic in (0xCAFEBABE, 0xCAFEBABF):
        count = struct.unpack_from(">I", data, 4)[0]
        if count < 1 or len(data) < 28:
            return {"format": "fat", "error": "No supported architecture"}
        offset = struct.unpack_from(">I", data, 16)[0]
        magic = struct.unpack_from(">I", data, offset)[0]
        endian = ">"
    if magic in (0xFEEDFACE, 0xFEEDFACF):
        endian = ">"
    elif magic in (0xCEFAEDFE, 0xCFFAEDFE):
        endian = "<"
    else:
        return {"format": "unknown"}
    is_64 = magic in (0xFEEDFACF, 0xCFFAEDFE)
    header_size = 32 if is_64 else 28
    if len(data) < offset + header_size:
        return {"format": "invalid"}
    flags = struct.unpack_from(f"{endian}I", data, offset + 24)[0]
    ncmds = struct.unpack_from(f"{endian}I", data, offset + 16)[0]
    commands = []
    cursor = offset + header_size
    encrypted = False
    for _ in range(min(ncmds, 4096)):
        if cursor + 8 > len(data):
            break
        cmd, cmdsize = struct.unpack_from(f"{endian}II", data, cursor)
        if cmdsize < 8 or cursor + cmdsize > len(data):
            break
        commands.append(cmd)
        if cmd in (0x21, 0x2C) and cursor + 16 <= len(data):
            cryptid = struct.unpack_from(f"{endian}I", data, cursor + 12)[0]
            encrypted = encrypted or cryptid != 0
        cursor += cmdsize
    return {
        "format": "Mach-O 64-bit" if is_64 else "Mach-O 32-bit",
        "pie": bool(flags & 0x200000),
        "no_heap_execution": bool(flags & 0x1000000),
        "code_signature": 0x1D in commands,
        "rpath_present": 0x8000001C in commands,
        "encrypted": encrypted,
        "stack_canary_symbols": b"___stack_chk_fail" in data,
        "arc_symbols": b"_objc_storeStrong" in data
        or b"_objc_retainAutoreleasedReturnValue" in data,
    }


def analyze_ipa(path: Path) -> dict[str, Any]:
    try:
        with zipfile.ZipFile(path) as archive:
            info_name = next(
                (
                    name
                    for name in archive.namelist()
                    if name.startswith("Payload/")
                    and name.count("/") == 2
                    and name.endswith(".app/Info.plist")
                ),
                None,
            )
            if not info_name:
                raise ValueError("IPA has no Payload/*.app/Info.plist")
            plist = _json_value(plistlib.loads(archive.read(info_name)))
            app_prefix = info_name.rsplit("/", 1)[0]
            entitlements = {}
            entitlement_name = next(
                (
                    name
                    for name in archive.namelist()
                    if name.lower().endswith("/entitlements.plist")
                ),
                None,
            )
            if entitlement_name:
                entitlements = _json_value(plistlib.loads(archive.read(entitlement_name)))
            else:
                profile_name = f"{app_prefix}/embedded.mobileprovision"
                if profile_name in archive.namelist():
                    profile_data = archive.read(profile_name)
                    start = profile_data.find(b"<?xml")
                    end = profile_data.find(b"</plist>", start)
                    if start >= 0 and end >= 0:
                        profile = plistlib.loads(profile_data[start : end + 8])
                        entitlements = _json_value(profile.get("Entitlements", {}))
            binary_checks = {"format": "unavailable"}
            executable = plist.get("CFBundleExecutable")
            if executable:
                binary_name = f"{app_prefix}/{executable}"
                if binary_name in archive.namelist():
                    binary_checks = _macho_checks(archive.read(binary_name))
    except (zipfile.BadZipFile, plistlib.InvalidFileException) as exc:
        raise ValueError("Invalid IPA archive or property list") from exc

    ats = plist.get("NSAppTransportSecurity", {})
    schemes = []
    for url_type in plist.get("CFBundleURLTypes", []):
        schemes.extend(url_type.get("CFBundleURLSchemes", []))
    checks = [
        {
            "name": "App Transport Security",
            "status": "fail" if ats.get("NSAllowsArbitraryLoads") else "pass",
            "severity": "high",
            "category": "MASVS-NETWORK",
            "details": "Arbitrary network loads are permitted."
            if ats.get("NSAllowsArbitraryLoads")
            else "Global arbitrary loads are disabled.",
        },
        {
            "name": "Debug entitlement",
            "status": "fail" if entitlements.get("get-task-allow") else "pass",
            "severity": "high",
            "category": "MASVS-RESILIENCE",
            "details": "get-task-allow permits debugger attachment."
            if entitlements.get("get-task-allow")
            else "No debug entitlement was found.",
        },
        {
            "name": "Custom URL schemes",
            "status": "review" if schemes else "pass",
            "severity": "low",
            "category": "MASVS-PLATFORM",
            "details": f"{len(schemes)} custom URL schemes require input-validation review.",
        },
        {
            "name": "Position-independent executable",
            "status": "pass" if binary_checks.get("pie") else "review",
            "severity": "med",
            "category": "MASVS-CODE",
            "details": f"Binary format: {binary_checks.get('format', 'unknown')}",
        },
    ]
    return {
        "package_name": plist.get("CFBundleIdentifier"),
        "app_name": plist.get("CFBundleDisplayName") or plist.get("CFBundleName"),
        "version_name": plist.get("CFBundleShortVersionString") or plist.get("CFBundleVersion"),
        "min_sdk": plist.get("MinimumOSVersion"),
        "target_sdk": None,
        "debuggable": bool(entitlements.get("get-task-allow")),
        "allow_backup": None,
        "permissions": sorted(key for key in plist if key.endswith("UsageDescription")),
        "exported_components": [],
        "plist": plist,
        "entitlements": entitlements,
        "ats": ats,
        "url_schemes": sorted(set(schemes)),
        "security_checks": checks,
        "binary_checks": binary_checks,
    }
