from __future__ import annotations

import argparse
import getpass
import sys

from . import auth, db


def cmd_init(_: argparse.Namespace) -> int:
    db.init_schema()
    print("schema initialised")
    return 0


def cmd_user_add(args: argparse.Namespace) -> int:
    email = args.email or input("email: ").strip()
    role = args.role
    pw = args.password or getpass.getpass("password: ")
    if len(pw) < 8:
        print("password must be >= 8 chars", file=sys.stderr)
        return 2
    uid = auth.create_user(email, pw, role)
    print(f"created user {uid}")
    return 0


def cmd_user_list(_: argparse.Namespace) -> int:
    for u in db.query("SELECT email, role, created_at FROM users ORDER BY created_at"):
        print(f"{u['role']:<7} {u['email']}  ({u['created_at']:%Y-%m-%d})")
    return 0


def cmd_user_passwd(args: argparse.Namespace) -> int:
    from .security import hash_password

    pw = args.password or getpass.getpass("new password: ")
    if len(pw) < 8:
        print("password must be >= 8 chars", file=sys.stderr)
        return 2
    db.execute(
        "UPDATE users SET password_hash = %s WHERE email = %s",
        (hash_password(pw), args.email.lower().strip()),
    )
    print("password reset")
    return 0


def cmd_project_ls(_: argparse.Namespace) -> int:
    for p in db.query(
        "SELECT p.name, p.client, u.email AS owner, p.created_at "
        "FROM projects p JOIN users u ON u.id = p.owner_id ORDER BY p.created_at DESC"
    ):
        print(f"- {p['name']} [{p['client'] or '-'}] owner={p['owner']}")
    return 0


def build() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(prog="cmpt", description="CyberMobile Rescue operations CLI")
    sub = ap.add_subparsers(dest="cmd", required=True)

    sub.add_parser("init", help="Create/upgrade schema").set_defaults(fn=cmd_init)

    u = sub.add_parser("user", help="User management").add_subparsers(dest="ucmd", required=True)
    ua = u.add_parser("add")
    ua.add_argument("--email")
    ua.add_argument("--password")
    ua.add_argument("--role", choices=["admin", "tester", "viewer"], default="tester")
    ua.set_defaults(fn=cmd_user_add)
    u.add_parser("list").set_defaults(fn=cmd_user_list)
    up = u.add_parser("passwd")
    up.add_argument("email")
    up.add_argument("--password")
    up.set_defaults(fn=cmd_user_passwd)

    p = sub.add_parser("project").add_subparsers(dest="pcmd", required=True)
    p.add_parser("list").set_defaults(fn=cmd_project_ls)

    return ap


def main(argv: list[str] | None = None) -> int:
    args = build().parse_args(argv)
    try:
        return int(args.fn(args))
    finally:
        db.close_pool()


if __name__ == "__main__":
    raise SystemExit(main())
