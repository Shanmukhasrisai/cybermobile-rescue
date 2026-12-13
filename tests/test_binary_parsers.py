from __future__ import annotations

import plistlib
import struct
import sys
import types
import zipfile
from pathlib import Path

from app.binary_parsers import analyze_apk, analyze_ipa


def test_analyze_ipa_extracts_security_metadata(tmp_path: Path) -> None:
    info = {
        "CFBundleIdentifier": "com.example.secure",
        "CFBundleDisplayName": "Secure App",
        "CFBundleShortVersionString": "1.2.3",
        "CFBundleExecutable": "SecureApp",
        "MinimumOSVersion": "15.0",
        "NSAppTransportSecurity": {"NSAllowsArbitraryLoads": True},
        "CFBundleURLTypes": [{"CFBundleURLSchemes": ["secure", "secure-auth"]}],
    }
    macho = struct.pack("<IiiIIIII", 0xFEEDFACF, 0x0100000C, 0, 2, 1, 16, 0x200000, 0)
    macho += struct.pack("<IIII", 0x1D, 16, 48, 0)
    ipa = tmp_path / "secure.ipa"
    with zipfile.ZipFile(ipa, "w") as archive:
        archive.writestr("Payload/Secure.app/Info.plist", plistlib.dumps(info))
        archive.writestr(
            "Payload/Secure.app/Entitlements.plist",
            plistlib.dumps({"get-task-allow": False}),
        )
        archive.writestr("Payload/Secure.app/SecureApp", macho)

    result = analyze_ipa(ipa)

    assert result["package_name"] == "com.example.secure"
    assert result["url_schemes"] == ["secure", "secure-auth"]
    assert result["binary_checks"]["pie"] is True
    assert result["binary_checks"]["code_signature"] is True
    assert result["security_checks"][0]["status"] == "fail"


def test_analyze_ipa_reads_mobileprovision_entitlements(tmp_path: Path) -> None:
    profile = plistlib.dumps({"Entitlements": {"get-task-allow": True}})
    ipa = tmp_path / "profile.ipa"
    with zipfile.ZipFile(ipa, "w") as archive:
        archive.writestr(
            "Payload/Profile.app/Info.plist",
            plistlib.dumps({"CFBundleIdentifier": "com.example.profile"}),
        )
        archive.writestr("Payload/Profile.app/embedded.mobileprovision", b"DER" + profile + b"END")

    result = analyze_ipa(ipa)
    assert result["entitlements"] == {"get-task-allow": True}
    assert result["debuggable"] is True


def test_analyze_apk_maps_manifest_to_masvs(monkeypatch, tmp_path: Path) -> None:
    import xml.etree.ElementTree as ET

    android = "http://schemas.android.com/apk/res/android"
    manifest = ET.Element("manifest")
    application = ET.SubElement(manifest, "application")
    activity = ET.SubElement(application, "activity", {f"{{{android}}}name": ".MainActivity"})
    ET.SubElement(activity, "intent-filter")

    class FakeAPK:
        def __init__(self, _: str) -> None:
            pass

        def get_permissions(self) -> list[str]:
            return ["android.permission.CAMERA", "android.permission.INTERNET"]

        def get_target_sdk_version(self) -> str:
            return "25"

        def get_attribute_value(self, _: str, name: str) -> str | None:
            return {"debuggable": "true", "allowBackup": "true"}.get(name)

        def get_android_manifest_xml(self):
            return manifest

        def get_package(self) -> str:
            return "com.example.apk"

        def get_app_name(self) -> str:
            return "APK Example"

        def get_androidversion_name(self) -> str:
            return "2.0"

        def get_min_sdk_version(self) -> str:
            return "21"

    androguard = types.ModuleType("androguard")
    core = types.ModuleType("androguard.core")
    apk_module = types.ModuleType("androguard.core.apk")
    apk_module.APK = FakeAPK  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "androguard", androguard)
    monkeypatch.setitem(sys.modules, "androguard.core", core)
    monkeypatch.setitem(sys.modules, "androguard.core.apk", apk_module)

    package = tmp_path / "example.apk"
    with zipfile.ZipFile(package, "w") as archive:
        archive.writestr("AndroidManifest.xml", "fixture")
    result = analyze_apk(package)

    assert result["package_name"] == "com.example.apk"
    assert result["debuggable"] is True
    assert result["exported_components"][0]["name"] == ".MainActivity"
    assert result["security_checks"][0]["status"] == "fail"
    assert result["security_checks"][2]["status"] == "fail"
