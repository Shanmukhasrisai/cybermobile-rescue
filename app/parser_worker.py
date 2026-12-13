"""Disposable parser process: resource budgets and a small JSON-only response."""

from __future__ import annotations

import contextlib
import json
import os
import sys


def main() -> None:
    if os.name == "posix":
        import resource

        resource.setrlimit(resource.RLIMIT_AS, (768 * 1024 * 1024, 768 * 1024 * 1024))
        resource.setrlimit(resource.RLIMIT_CPU, (20, 20))
        resource.setrlimit(resource.RLIMIT_FSIZE, (8 * 1024 * 1024, 8 * 1024 * 1024))
    from pathlib import Path

    from .binary_parsers import analyze_apk, analyze_ipa

    try:
        with contextlib.redirect_stdout(sys.stderr):
            result = (analyze_apk if sys.argv[1] == "apk" else analyze_ipa)(Path(sys.argv[2]))
        print(json.dumps({"result": result}))
    except Exception:
        # Treat all package/library parsing errors as invalid input, never expose internals.
        print(json.dumps({"error": "Invalid or unsupported package structure"}))


if __name__ == "__main__":
    main()
