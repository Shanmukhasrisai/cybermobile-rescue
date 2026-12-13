from __future__ import annotations

from app.services.threat_feeds import parse_cisa, parse_nvd


def test_parse_nvd_mobile_advisory() -> None:
    payload = {
        "vulnerabilities": [
            {
                "cve": {
                    "id": "CVE-2026-0001",
                    "published": "2026-01-02T00:00:00Z",
                    "descriptions": [{"lang": "en", "value": "Android framework issue"}],
                    "metrics": {"cvssMetricV31": [{"cvssData": {"baseSeverity": "CRITICAL"}}]},
                }
            }
        ]
    }
    rows = parse_nvd(payload)
    assert len(rows) == 1
    assert rows[0]["external_id"] == "CVE-2026-0001"
    assert rows[0]["severity"] == "crit"
    assert rows[0]["platform"] == "android"


def test_parse_cisa_keeps_only_mobile_records() -> None:
    payload = {
        "vulnerabilities": [
            {
                "cveID": "CVE-2026-0002",
                "vulnerabilityName": "iOS WebKit issue",
                "shortDescription": "Mobile browser memory corruption",
                "dateAdded": "2026-01-03",
            },
            {"cveID": "CVE-2026-0003", "vulnerabilityName": "Desktop database issue"},
        ]
    }
    rows = parse_cisa(payload)
    assert len(rows) == 1
    assert rows[0]["external_id"] == "CVE-2026-0002"
    assert rows[0]["source"] == "cisa"
    assert rows[0]["platform"] == "ios"
