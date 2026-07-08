# Security Policy

## Supported versions

The `main` branch receives security updates. Tagged releases older than the
most recent minor version are not maintained.

## Reporting a vulnerability

Please report suspected vulnerabilities privately:

- Email the maintainers via the address listed on the repository owner's
  GitHub profile, **or**
- Use GitHub's **Report a vulnerability** button under the Security tab.

Include:

- A description of the issue and its impact
- Steps to reproduce (proof-of-concept if possible)
- Affected version / commit hash
- Any suggested remediation

We aim to acknowledge reports within 72 hours and to ship a fix or mitigation
within 30 days for confirmed high-severity issues.

## Scope

In scope:

- Authentication and session handling (`app/auth.py`, `app/security.py`)
- Evidence upload / download (`app/routers/evidence.py`)
- RBAC enforcement across routers
- SQL construction in `app/db.py`
- CLI privilege boundaries (`app/cli.py`)

Out of scope:

- Vulnerabilities requiring physical access to the server host
- Denial of service from unrealistic traffic volumes
- Missing best-practice HTTP headers when running without a reverse proxy
  (production deployments are expected to sit behind nginx/Caddy with TLS)

## Please do not

- Publicly disclose issues before a fix is available
- Run automated scans against hosted instances you do not own
- Test against production data you are not authorized to touch

## Authorized testing only

CyberMobilePenTest is a tool for **authorized** security assessments. Using it
against systems, applications, or accounts without written permission is
illegal in most jurisdictions and violates this project's intended use.
