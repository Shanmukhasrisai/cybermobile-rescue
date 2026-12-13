from decimal import Decimal

import pytest
from fastapi import HTTPException

from app.routers.findings import _parse_cvss


@pytest.mark.parametrize("raw, expected", [("", None), ("0", Decimal("0")), ("10", Decimal("10"))])
def test_parse_cvss_accepts_empty_and_boundaries(raw, expected):
    assert _parse_cvss(raw) == expected


@pytest.mark.parametrize("raw", ["-0.1", "10.1", "NaN", "Infinity", "not-a-number"])
def test_parse_cvss_rejects_invalid_or_non_finite_values(raw):
    with pytest.raises(HTTPException) as exc_info:
        _parse_cvss(raw)

    assert exc_info.value.status_code == 400
