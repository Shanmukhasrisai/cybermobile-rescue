from app.cli import build


def test_cli_parses_commands():
    ap = build()
    args = ap.parse_args(
        ["user", "add", "--email", "a@b.c", "--password", "12345678", "--role", "admin"]
    )
    assert args.cmd == "user" and args.ucmd == "add" and args.role == "admin"

    args = ap.parse_args(["init"])
    assert args.cmd == "init"

    args = ap.parse_args(["project", "list"])
    assert args.cmd == "project" and args.pcmd == "list"
