from __future__ import annotations

import plistlib
import struct
import subprocess
import sys
import types
import zipfile
from types import SimpleNamespace
from unittest.mock import MagicMock
from uuid import uuid4

import pytest
from fastapi import HTTPException

from app import binary_parsers as parsers
from app import parser_runner
from app.routers import binary


def ipa_file(path, info=None, entries=None):
    with zipfile.ZipFile(path, "w") as archive:
        archive.writestr(
            "Payload/Test.app/Info.plist", plistlib.dumps(info if info is not None else {})
        )
        for name, data in (entries or {}).items():
            archive.writestr(name, data)
    return path


@pytest.mark.parametrize(
    "info",
    [
        [],
        {"NSAppTransportSecurity": "bad"},
        {"CFBundleURLTypes": "bad"},
        {"CFBundleURLTypes": [{"CFBundleURLSchemes": [1]}]},
        {"CFBundleExecutable": "../wrong"},
        {"CFBundleIdentifier": 123},
        {"NSAppTransportSecurity": {"NSAllowsArbitraryLoads": "false"}},
    ],
)
def test_malformed_ipa_types_are_validation_errors(tmp_path, info):
    with pytest.raises(ValueError):
        parsers.analyze_ipa(ipa_file(tmp_path / "bad.ipa", info))


def test_unrelated_entitlements_do_not_determine_debug_result(tmp_path):
    result = parsers.analyze_ipa(
        ipa_file(
            tmp_path / "unknown.ipa",
            entries={"Other/Entitlements.plist": plistlib.dumps({"get-task-allow": False})},
        )
    )
    assert result["debuggable"] is None
    assert result["security_checks"][1]["status"] == "unknown"


def test_false_unverified_entitlement_requires_review(tmp_path):
    result = parsers.analyze_ipa(
        ipa_file(
            tmp_path / "local.ipa",
            entries={
                "Payload/Test.app/Entitlements.plist": plistlib.dumps({"get-task-allow": False})
            },
        )
    )
    assert result["security_checks"][1]["status"] == "review"


@pytest.mark.parametrize(
    "name,limit",
    [
        ("MAX_ARCHIVE_ENTRIES", 0),
        ("MAX_EXPANDED_BYTES", 1),
        ("MAX_MEMBER_BYTES", 1),
        ("MAX_PLIST_BYTES", 1),
    ],
)
def test_archive_budgets_are_enforced(tmp_path, monkeypatch, name, limit):
    path = ipa_file(tmp_path / "large.ipa")
    monkeypatch.setattr(parsers, name, limit)
    with pytest.raises(ValueError, match="limit"):
        parsers.analyze_ipa(path)


def test_duplicate_archive_members_rejected(tmp_path):
    path = ipa_file(tmp_path / "duplicate.ipa")
    with pytest.warns(UserWarning), zipfile.ZipFile(path, "a") as archive:
        archive.writestr("Payload/Test.app/Info.plist", plistlib.dumps({}))
    with pytest.raises(ValueError, match="duplicate"):
        parsers.analyze_ipa(path)


def test_expansion_read_enforces_actual_bytes():
    archive = MagicMock()
    archive.getinfo.return_value.file_size = 0
    archive.open.return_value.__enter__.return_value.read.return_value = b"12345"
    with pytest.raises(ValueError, match="expanded"):
        parsers._read_member(archive, "file", 4)


def thin(pie=True):
    return struct.pack("<IiiIIIII", 0xFEEDFACF, 0x0100000C, 0, 2, 0, 0, 0x200000 if pie else 0, 0)


@pytest.mark.parametrize("fat64", [False, True])
def test_fat_inspects_all_architectures(fat64):
    size = 32 if fat64 else 20
    start = 8 + size * 2
    fmt = ">IIQQII" if fat64 else ">IIIII"

    def entry(offset):
        return struct.pack(fmt, 12, 0, offset, 32, 0, *([0] if fat64 else []))

    data = struct.pack(">II", 0xCAFEBABF if fat64 else 0xCAFEBABE, 2)
    data += entry(start) + entry(start + 32) + thin(True) + thin(False)
    result = parsers._macho_checks(data)
    assert len(result["architectures"]) == 2
    assert result["pie"] is False
    assert "not signature verification" in result["qualification"]


@pytest.mark.parametrize(
    "data",
    [
        struct.pack(">II", 0xCAFEBABE, 1) + struct.pack(">IIIII", 12, 0, 9999, 32, 0),
        struct.pack(">II", 0xCAFEBABF, 1) + struct.pack(">IIQQII", 12, 0, 2**40, 32, 0, 0),
        struct.pack("<IiiIIIII", 0xFEEDFACF, 12, 0, 2, 1, 8, 0, 0) + struct.pack("<II", 1, 100),
    ],
)
def test_macho_invalid_ranges_are_validation_errors(data):
    with pytest.raises(ValueError):
        parsers._macho_checks(data)


def test_parser_timeout_is_controlled(monkeypatch, tmp_path):
    def timeout(*args, **kwargs):
        raise subprocess.TimeoutExpired(args[0], 1)

    monkeypatch.setattr(parser_runner.subprocess, "run", timeout)
    with pytest.raises(ValueError, match="time limit"):
        parser_runner.parse_package("ipa", tmp_path / "slow.ipa")


def test_parser_output_budget(monkeypatch, tmp_path):
    def oversized(*args, **kwargs):
        kwargs["stdout"].write(b"x" * 5)
        return SimpleNamespace(returncode=0)

    monkeypatch.setattr(parser_runner, "MAX_RESULT_BYTES", 4)
    monkeypatch.setattr(parser_runner.subprocess, "run", oversized)
    with pytest.raises(ValueError, match="resource budget"):
        parser_runner.parse_package("ipa", tmp_path / "large.ipa")


@pytest.mark.asyncio
async def test_invalid_package_route_returns_400(monkeypatch, tmp_path):
    monkeypatch.setattr(
        binary.auth, "require_user", lambda r: {"id": str(uuid4()), "role": "tester"}
    )
    monkeypatch.setattr(binary, "load_assessment", lambda *a: ({}, {}))
    monkeypatch.setattr(
        binary, "settings", SimpleNamespace(evidence_dir=tmp_path, max_upload_bytes=100)
    )
    monkeypatch.setattr(
        binary, "parse_package", lambda *a: (_ for _ in ()).throw(ValueError("Invalid package"))
    )
    upload = MagicMock(filename="bad.ipa")
    from unittest.mock import AsyncMock

    upload.read = AsyncMock(side_effect=[b"bad", b""])
    with pytest.raises(HTTPException) as err:
        await binary.upload(MagicMock(), "ipa", uuid4(), upload)
    assert err.value.status_code == 400
    assert not list(tmp_path.iterdir())


@pytest.mark.parametrize("sdk", [None, "current", "16"])
def test_android_alias_provider_and_permission_defaults(monkeypatch, tmp_path, sdk):
    import xml.etree.ElementTree as ET

    ns = "{http://schemas.android.com/apk/res/android}"
    manifest = ET.Element("manifest")
    app = ET.SubElement(manifest, "application", {ns + "permission": "test.guard"})
    alias = ET.SubElement(app, "activity-alias", {ns + "name": ".Alias"})
    ET.SubElement(alias, "intent-filter")
    ET.SubElement(app, "provider", {ns + "name": ".Provider", ns + "readPermission": "test.read"})

    class APK:
        def __init__(self, path):
            pass

        def get_permissions(self):
            return []

        def get_target_sdk_version(self):
            return sdk

        def get_attribute_value(self, *args):
            return None

        def get_android_manifest_xml(self):
            return manifest

        def get_package(self):
            return "test.app"

        def get_app_name(self):
            return "Test"

        def get_androidversion_name(self):
            return "1"

        def get_min_sdk_version(self):
            return "16"

    module = types.ModuleType("androguard.core.apk")
    module.APK = APK
    monkeypatch.setitem(sys.modules, "androguard.core.apk", module)
    path = tmp_path / "test.apk"
    with zipfile.ZipFile(path, "w") as archive:
        archive.writestr("AndroidManifest.xml", "fixture")
    result = parsers.analyze_apk(path)
    alias, provider = result["exported_components"]
    assert alias["type"] == "activity-alias"
    assert alias["permission"] == "test.guard"
    assert provider["write_permission"] == "test.guard"
    assert provider["read_permission"] == "test.read"
    assert result["security_checks"][2]["status"] == ("fail" if sdk == "16" else "unknown")


def test_real_worker_parses_ipa_and_rejects_malformed_fields(tmp_path):
    path = ipa_file(tmp_path / "valid.ipa", {"CFBundleIdentifier": "test.worker"})
    assert parser_runner.parse_package("ipa", path)["package_name"] == "test.worker"
    path = ipa_file(tmp_path / "bad.ipa", {"NSAppTransportSecurity": "wrong"})
    with pytest.raises(ValueError):
        parser_runner.parse_package("ipa", path)


def test_macho_signature_offsets_must_fit_binary():
    header = struct.pack("<IiiIIIII", 0xFEEDFACF, 12, 0, 2, 1, 16, 0, 0)
    with pytest.raises(ValueError, match="signature payload"):
        parsers._macho_checks(header + struct.pack("<IIII", 0x1D, 16, 9999, 100))
