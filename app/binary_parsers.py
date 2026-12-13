from __future__ import annotations

import plistlib
import struct
import zipfile
from datetime import date, datetime
from pathlib import Path
from typing import Any

MAX_ARCHIVE_ENTRIES = 10000
MAX_EXPANDED_BYTES = 512 * 1024 * 1024
MAX_MEMBER_BYTES = 128 * 1024 * 1024
MAX_PLIST_BYTES = 2 * 1024 * 1024
MIN_TARGET_SDK = 26  # Explicit legacy baseline, not a current Play Store compliance claim.
DANGEROUS_ANDROID_PERMISSIONS = {
    "android.permission.READ_SMS",
    "android.permission.SEND_SMS",
    "android.permission.RECORD_AUDIO",
    "android.permission.CAMERA",
    "android.permission.ACCESS_FINE_LOCATION",
    "android.permission.READ_CONTACTS",
    "android.permission.READ_EXTERNAL_STORAGE",
}


def _check_archive(archive: zipfile.ZipFile) -> None:
    entries = archive.infolist()
    if len(entries) > MAX_ARCHIVE_ENTRIES:
        raise ValueError("Archive entry limit exceeded")
    if len({entry.filename for entry in entries}) != len(entries):
        raise ValueError("Archive contains ambiguous duplicate entries")
    total = 0
    for entry in entries:
        total += entry.file_size
        if entry.file_size > MAX_MEMBER_BYTES or total > MAX_EXPANDED_BYTES:
            raise ValueError("Archive expanded size limit exceeded")
        if entry.flag_bits & 1:
            raise ValueError("Encrypted archive entries are unsupported")


def _read_member(archive: zipfile.ZipFile, name: str, limit: int = MAX_MEMBER_BYTES) -> bytes:
    if archive.getinfo(name).file_size > limit:
        raise ValueError("Archive member size limit exceeded")
    with archive.open(name) as stream:
        data = stream.read(limit + 1)
    if len(data) > limit:
        raise ValueError("Archive member expanded beyond its limit")
    return data


def _mapping(value: Any, name: str) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise ValueError(f"{name} must be a dictionary")
    return value


def _string(value: Any, name: str) -> str | None:
    if value is not None and not isinstance(value, str):
        raise ValueError(f"{name} must be a string")
    return value


def _boolean(value: Any, name: str) -> bool | None:
    if value is not None and not isinstance(value, bool):
        raise ValueError(f"{name} must be a boolean")
    return value


def analyze_apk(path: Path) -> dict[str, Any]:
    from androguard.core.apk import APK

    with zipfile.ZipFile(path) as archive:
        _check_archive(archive)
    apk = APK(str(path))
    raw_permissions = apk.get_permissions()
    if not isinstance(raw_permissions, list) or not all(
        isinstance(p, str) for p in raw_permissions
    ):
        raise ValueError("Android permissions must be strings")
    permissions = sorted(set(raw_permissions))
    target_sdk = _string(apk.get_target_sdk_version(), "Target SDK")
    sdk_number = int(target_sdk) if target_sdk and target_sdk.isdigit() else None
    debug_value = apk.get_attribute_value("application", "debuggable")
    backup_value = apk.get_attribute_value("application", "allowBackup")
    if debug_value not in (None, "true", "false") or backup_value not in (None, "true", "false"):
        raise ValueError("Invalid Android application boolean")
    debuggable = debug_value == "true"
    allow_backup = backup_value != "false"
    manifest = apk.get_android_manifest_xml()
    if manifest is None or not hasattr(manifest, "iter"):
        raise ValueError("Android manifest is unavailable")
    android = "{http://schemas.android.com/apk/res/android}"
    application = next(iter(manifest.iter("application")), None)
    inherited = application.attrib.get(android + "permission") if application is not None else None
    exported = []
    for kind in ("activity", "activity-alias", "service", "receiver", "provider"):
        for component in manifest.iter(kind):
            value = component.attrib.get(android + "exported")
            if value not in (None, "true", "false"):
                raise ValueError("Invalid Android exported flag")
            has_filter = component.find("intent-filter") is not None
            unknown = value is None and kind == "provider" and sdk_number is None
            default = (
                sdk_number is not None and sdk_number <= 16 if kind == "provider" else has_filter
            )
            if value == "true" or (value is None and (default or unknown)):
                permission = component.attrib.get(android + "permission", inherited)
                exported.append(
                    {
                        "type": kind,
                        "name": component.attrib.get(android + "name", "unknown"),
                        "permission": permission,
                        "exported": "unknown" if unknown else True,
                        "read_permission": component.attrib.get(
                            android + "readPermission", permission
                        ),
                        "write_permission": component.attrib.get(
                            android + "writePermission", permission
                        ),
                        "target_activity": component.attrib.get(android + "targetActivity"),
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
            "status": "unknown"
            if sdk_number is None
            else ("fail" if sdk_number < MIN_TARGET_SDK else "pass"),
            "severity": "med",
            "category": "MASVS-CODE",
            "details": f"Target SDK: {target_sdk or 'unknown'}. Legacy baseline: {MIN_TARGET_SDK}; not current store compliance.",
        },
        {
            "name": "Exported component review",
            "status": "review" if exported else "pass",
            "severity": "low",
            "category": "MASVS-PLATFORM",
            "details": f"{len(exported)} potentially exported components require authorization review.",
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
        "package_name": _string(apk.get_package(), "Package name"),
        "app_name": _string(apk.get_app_name(), "App name"),
        "version_name": _string(apk.get_androidversion_name(), "Version"),
        "min_sdk": _string(apk.get_min_sdk_version(), "Minimum SDK"),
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
    if isinstance(value, list | tuple):
        return [_json_value(item) for item in value]
    if isinstance(value, bytes):
        return value.hex()
    if isinstance(value, datetime | date):
        return value.isoformat()
    if value is None or isinstance(value, str | int | float | bool):
        return value
    return str(value)


def _thin_macho(data: bytes) -> dict[str, Any]:
    if len(data) < 4:
        return {"format": "unavailable"}
    magic = struct.unpack_from(">I", data)[0]
    if magic in (0xFEEDFACE, 0xFEEDFACF):
        endian = ">"
    elif magic in (0xCEFAEDFE, 0xCFFAEDFE):
        endian = "<"
    else:
        return {"format": "unknown"}
    is_64 = magic in (0xFEEDFACF, 0xCFFAEDFE)
    header = 32 if is_64 else 28
    if len(data) < header:
        raise ValueError("Truncated Mach-O header")
    ncmds, sizeofcmds, flags = struct.unpack_from(f"{endian}III", data, 16)
    end = header + sizeofcmds
    if end > len(data) or ncmds > 4096:
        raise ValueError("Invalid Mach-O command table")
    commands = []
    cursor = header
    encrypted = False
    for _ in range(ncmds):
        if cursor + 8 > end:
            raise ValueError("Truncated Mach-O load command")
        cmd, size = struct.unpack_from(f"{endian}II", data, cursor)
        if size < 8 or cursor + size > end:
            raise ValueError("Invalid Mach-O load command size")
        commands.append(cmd)
        if cmd == 0x1D:
            if size < 16:
                raise ValueError("Truncated Mach-O signature command")
            signature_offset, signature_size = struct.unpack_from(f"{endian}II", data, cursor + 8)
            if signature_offset + signature_size > len(data):
                raise ValueError("Mach-O signature payload exceeds binary bounds")
        if cmd in (0x21, 0x2C):
            if size < (24 if cmd == 0x2C else 20):
                raise ValueError("Truncated Mach-O encryption command")
            encrypted = encrypted or struct.unpack_from(f"{endian}I", data, cursor + 16)[0] != 0
        cursor += size
    if cursor != end:
        raise ValueError("Mach-O command table length mismatch")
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
        "qualification": "Header flags and command/symbol presence only; signatures and mitigation coverage are not verified.",
    }


def _macho_checks(data: bytes) -> dict[str, Any]:
    if len(data) < 4:
        return {"format": "unavailable"}
    magic = struct.unpack_from(">I", data)[0]
    if magic not in (0xCAFEBABE, 0xCAFEBABF, 0xBEBAFECA, 0xBFBAFECA):
        return _thin_macho(data)
    if len(data) < 8:
        raise ValueError("Truncated FAT header")
    endian = ">" if magic in (0xCAFEBABE, 0xCAFEBABF) else "<"
    fat64 = magic in (0xCAFEBABF, 0xBFBAFECA)
    count = struct.unpack_from(f"{endian}I", data, 4)[0]
    entry_size = 32 if fat64 else 20
    table_end = 8 + count * entry_size
    if not 1 <= count <= 32 or table_end > len(data):
        raise ValueError("Invalid FAT architecture table")
    architectures = []
    ranges: list[tuple[int, int]] = []
    for i in range(count):
        position = 8 + i * entry_size
        cpu, subtype = struct.unpack_from(f"{endian}II", data, position)
        offset, size = struct.unpack_from(f"{endian}{'QQ' if fat64 else 'II'}", data, position + 8)
        if offset < table_end or size < 4 or offset + size > len(data):
            raise ValueError("FAT architecture exceeds binary bounds")
        if any(offset < b and a < offset + size for a, b in ranges):
            raise ValueError("Overlapping FAT architectures")
        ranges.append((offset, offset + size))
        architectures.append(
            {"cpu": cpu, "subtype": subtype, **_thin_macho(data[offset : offset + size])}
        )
    return {
        "format": "FAT64" if fat64 else "FAT",
        "architectures": architectures,
        "pie": all(a.get("pie") is True for a in architectures),
        "qualification": "All slices inspected; header flags and command/symbol presence are not signature verification.",
    }


def analyze_ipa(path: Path) -> dict[str, Any]:
    with zipfile.ZipFile(path) as archive:
        _check_archive(archive)
        names = archive.namelist()
        info_names = [
            name
            for name in names
            if name.startswith("Payload/")
            and name.count("/") == 2
            and name.endswith(".app/Info.plist")
        ]
        if len(info_names) != 1:
            raise ValueError("IPA must contain exactly one main Payload/*.app/Info.plist")
        info_name = info_names[0]
        plist = _mapping(
            _json_value(plistlib.loads(_read_member(archive, info_name, MAX_PLIST_BYTES))),
            "Info.plist",
        )
        for key in (
            "CFBundleIdentifier",
            "CFBundleDisplayName",
            "CFBundleName",
            "CFBundleExecutable",
            "CFBundleShortVersionString",
            "CFBundleVersion",
            "MinimumOSVersion",
        ):
            _string(plist.get(key), key)
        app_prefix = info_name.rsplit("/", 1)[0]
        entitlements: dict[str, Any] = {}
        source = "unavailable"
        entitlement_name = f"{app_prefix}/Entitlements.plist"
        if entitlement_name in names:
            entitlements = _mapping(
                _json_value(
                    plistlib.loads(_read_member(archive, entitlement_name, MAX_PLIST_BYTES))
                ),
                "Entitlements",
            )
            source = "App-local Entitlements.plist (unverified declaration)"
        else:
            profile_name = f"{app_prefix}/embedded.mobileprovision"
            if profile_name in names:
                profile_data = _read_member(archive, profile_name, MAX_PLIST_BYTES)
                start = profile_data.find(b"<?xml")
                end = profile_data.find(b"</plist>", start)
                if start < 0 or end < 0:
                    raise ValueError("Provisioning profile property list is unavailable")
                profile = _mapping(
                    plistlib.loads(profile_data[start : end + 8]), "Provisioning profile"
                )
                entitlements = _mapping(
                    _json_value(profile.get("Entitlements", {})), "Entitlements"
                )
                source = "Provisioning profile (not verified executable entitlements)"
        debug = _boolean(entitlements.get("get-task-allow"), "get-task-allow")
        binary_checks: dict[str, Any] = {"format": "unavailable"}
        executable = plist.get("CFBundleExecutable")
        if executable:
            if "/" in executable or "\\" in executable or executable in (".", ".."):
                raise ValueError("Executable must be an app-local filename")
            binary_name = f"{app_prefix}/{executable}"
            if binary_name in names:
                binary_checks = _macho_checks(_read_member(archive, binary_name))
    ats = _mapping(plist.get("NSAppTransportSecurity", {}), "App Transport Security")
    arbitrary = _boolean(ats.get("NSAllowsArbitraryLoads"), "NSAllowsArbitraryLoads")
    url_types = plist.get("CFBundleURLTypes", [])
    if not isinstance(url_types, list):
        raise ValueError("URL types must be a list")
    schemes = []
    for url_type in url_types:
        values = _mapping(url_type, "URL type").get("CFBundleURLSchemes", [])
        if not isinstance(values, list) or not all(isinstance(value, str) for value in values):
            raise ValueError("URL schemes must be strings")
        schemes.extend(values)
    checks = [
        {
            "name": "App Transport Security",
            "status": "fail" if arbitrary else "pass",
            "severity": "high",
            "category": "MASVS-NETWORK",
            "details": "Arbitrary network loads are permitted."
            if arbitrary
            else "Global arbitrary loads are disabled; per-domain exceptions still need review.",
        },
        {
            "name": "Debug entitlement",
            "status": "fail" if debug is True else ("review" if debug is False else "unknown"),
            "severity": "high",
            "category": "MASVS-RESILIENCE",
            "details": f"Source: {source}. Signed executable entitlements are not verified.",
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
            "details": f"Binary format: {binary_checks.get('format', 'unknown')}; header-flag inspection only.",
        },
    ]
    return {
        "package_name": plist.get("CFBundleIdentifier"),
        "app_name": plist.get("CFBundleDisplayName") or plist.get("CFBundleName"),
        "version_name": plist.get("CFBundleShortVersionString") or plist.get("CFBundleVersion"),
        "min_sdk": plist.get("MinimumOSVersion"),
        "target_sdk": None,
        "debuggable": debug,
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
