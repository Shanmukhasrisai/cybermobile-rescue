from __future__ import annotations

import json
from typing import Any
from urllib.parse import urlencode
from urllib.request import Request, urlopen

NVD_URL = "https://services.nvd.nist.gov/rest/json/cves/2.0"
CISA_KEV_URL = "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json"


def _platform(text: str) -> str:
    lowered = text.lower()
    if "android" in lowered:
        return "android"
    if any(term in lowered for term in ("ios", "iphone", "ipad", "webkit")):
        return "ios"
    return "all"


def _severity(value: str | None) -> str:
    return {
        "CRITICAL": "crit",
        "HIGH": "high",
        "MEDIUM": "med",
        "LOW": "low",
        "INFORMATIONAL": "info",
    }.get((value or "").upper(), "med")


def _nvd_severity(cve: dict[str, Any]) -> str:
    metrics = cve.get("metrics", {})
    for key in ("cvssMetricV31", "cvssMetricV30", "cvssMetricV2"):
        entries = metrics.get(key) or []
        if entries:
            data = entries[0].get("cvssData", {})
            return _severity(data.get("baseSeverity") or entries[0].get("baseSeverity"))
    return "med"


def parse_nvd(payload: dict[str, Any], limit: int = 20) -> list[dict[str, Any]]:
    rows = []
    for item in payload.get("vulnerabilities", [])[:limit]:
        cve = item.get("cve", {})
        descriptions = cve.get("descriptions", [])
        description = next(
            (entry.get("value", "") for entry in descriptions if entry.get("lang") == "en"),
            "",
        )
        external_id = cve.get("id")
        if not external_id:
            continue
        rows.append(
            {
                "external_id": external_id,
                "source": "nvd",
                "title": f"{external_id}: mobile security advisory",
                "description": description,
                "severity": _nvd_severity(cve),
                "platform": _platform(description),
                "url": f"https://nvd.nist.gov/vuln/detail/{external_id}",
                "published_at": cve.get("published"),
            }
        )
    return rows


def parse_cisa(payload: dict[str, Any], limit: int = 20) -> list[dict[str, Any]]:
    rows = []
    for item in payload.get("vulnerabilities", []):
        text = " ".join(
            str(item.get(key, ""))
            for key in ("product", "vendorProject", "vulnerabilityName", "shortDescription")
        )
        if not any(
            term in text.lower()
            for term in ("android", "ios", "iphone", "ipad", "mobile", "webkit")
        ):
            continue
        external_id = item.get("cveID")
        if not external_id:
            continue
        rows.append(
            {
                "external_id": external_id,
                "source": "cisa",
                "title": item.get("vulnerabilityName") or external_id,
                "description": item.get("shortDescription") or item.get("requiredAction"),
                "severity": "high",
                "platform": _platform(text),
                "url": f"https://nvd.nist.gov/vuln/detail/{external_id}",
                "published_at": item.get("dateAdded"),
            }
        )
        if len(rows) >= limit:
            break
    return rows


def _download(url: str) -> dict[str, Any]:
    request = Request(url, headers={"User-Agent": "CyberMobile-Rescue-ThreatIntel/1.0"})
    with urlopen(request, timeout=15) as response:  # noqa: S310 - fixed public HTTPS feeds
        return json.load(response)


def fetch_public_advisories() -> list[dict[str, Any]]:
    nvd = _download(f"{NVD_URL}?{urlencode({'keywordSearch': 'mobile', 'resultsPerPage': 20})}")
    cisa = _download(CISA_KEV_URL)
    return parse_nvd(nvd) + parse_cisa(cisa)
