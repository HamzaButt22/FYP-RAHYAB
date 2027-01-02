"""Rahyaab developer commands. Works the same on Windows, macOS and Linux (standard library only).

    python tools/dev.py <command>

Local stack (Docker):  setup, db, migrate, roles, seed, reset, up, down, logs
Admin (local database): admin <command> ...   e.g. python tools/dev.py admin --help
FYP-1 demo data:        demo [--fresh] [--new-password]   (needs the stack running: `up`)
Checks:                test, lint, check (everything CI runs that works offline)
Browser tests:         e2e (Playwright against the running stack; start it first with `up`)

VS Code runs these through Terminal -> Run Task (see .vscode/tasks.json).
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import os
import secrets
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOCKER = ROOT / "infra" / "docker"
DEV_PW = "change-me-locally"  # local development only; never used outside your machine


def which(tool: str) -> str | None:
    """The program to run for `tool`, or None. On Windows, a PATHEXT match (docker.exe, pnpm.cmd) comes first.

    Some Pythons on Windows (3.12.0 among them) let shutil.which return an extensionless file of the same name
    that sits beside the real program, such as Docker Desktop's `docker` shell script or npm's `pnpm` shim.
    Windows cannot start those (WinError 193), so they are only a last resort here.
    """
    if os.name == "nt" and not Path(tool).suffix:
        for ext in os.environ.get("PATHEXT", ".COM;.EXE;.BAT;.CMD").split(os.pathsep):
            if ext and (hit := shutil.which(tool + ext.lower())):
                return hit
    return shutil.which(tool)


def run(cmd: list[str], cwd: Path = ROOT, stdin: bytes | None = None, check: bool = True) -> int:
    print(f"\n$ {' '.join(cmd)}   (in {cwd.relative_to(ROOT) if cwd != ROOT else '.'})", flush=True)
    exe = which(cmd[0])  # docker.exe, pnpm.cmd, npx.cmd on Windows
    result = subprocess.run([exe or cmd[0], *cmd[1:]], cwd=cwd, input=stdin)
    if check and result.returncode != 0:
        sys.exit(result.returncode)
    return result.returncode


def compose(*args: str, stdin: bytes | None = None, check: bool = True) -> int:
    return run(["docker", "compose", "-p", "rahyaab-dev", *args], cwd=DOCKER, stdin=stdin, check=check)


def need(tool: str, hint: str) -> None:
    if which(tool) is None:
        sys.exit(f"'{tool}' was not found. {hint}")


# ------------------------------------------------------------------ local stack
def setup() -> None:
    """Create infra/docker/.env and the local secret files (only if they don't exist yet)."""
    env = DOCKER / ".env"
    if not env.exists():
        shutil.copyfile(DOCKER / ".env.example", env)
        # Individual sign-up is on for local work only; .env.example leaves it out, so a real server keeps it off.
        with env.open("a", encoding="utf-8") as f:
            f.write("INDIVIDUAL_SIGNUP=true\n")
        print("created infra/docker/.env from .env.example (git-ignored)")
    # The API signs tokens even in development, so give the local .env a random signing key once.
    lines = env.read_text(encoding="utf-8").splitlines()
    if "JWT_SIGNING_KEY=" in lines:
        lines[lines.index("JWT_SIGNING_KEY=")] = f"JWT_SIGNING_KEY={secrets.token_urlsafe(48)}"
        env.write_text("\n".join(lines) + "\n", encoding="utf-8")
        print("added a random JWT_SIGNING_KEY to infra/docker/.env (local only)")
    # The key for class and claim code hashes (codes.py). Older .env files have no line for it yet.
    lines = env.read_text(encoding="utf-8").splitlines()
    pepper = [i for i, line in enumerate(lines) if line.startswith("CODE_PEPPER=")]
    if not pepper or lines[pepper[0]] == "CODE_PEPPER=":
        new = f"CODE_PEPPER={secrets.token_urlsafe(48)}"
        if pepper:
            lines[pepper[0]] = new
        else:
            lines.append(new)
        env.write_text("\n".join(lines) + "\n", encoding="utf-8")
        print("added a random CODE_PEPPER to infra/docker/.env (local only)")
    sec = DOCKER / "secrets"
    sec.mkdir(exist_ok=True)
    key = sec / "data_key_wrapper"
    if not key.exists():
        key.write_text(base64.b64encode(secrets.token_bytes(32)).decode() + "\n")
        print("created infra/docker/secrets/data_key_wrapper (random, local only)")
    (sec / "backup.env").touch(exist_ok=True)
    print("setup done")


def db() -> None:
    need("docker", "Install Docker Desktop and start it.")
    setup()
    compose("up", "-d", "db")
    for _ in range(60):
        if compose("exec", "-T", "db", "pg_isready", "-U", "rahyaab_admin", "-d", "rahyaab", check=False) == 0:
            print("database ready on localhost:5432")
            return
        time.sleep(2)
    sys.exit("the database did not become ready")


def migrate() -> None:
    db()
    compose("build", "api")  # the migrate service runs the API image
    compose("--profile", "migrate", "run", "--rm", "migrate")


def roles() -> None:
    sql = (ROOT / "database" / "set_role_passwords.sql").read_bytes()
    pw = [f"{v}={DEV_PW}" for v in ("api_pw", "jobs_pw", "research_pw", "guardian_pw")]
    args = ["exec", "-T", "db", "psql", "-q", "-v", "ON_ERROR_STOP=1", "-U", "rahyaab_admin", "-d", "rahyaab"]
    for p in pw:
        args += ["-v", p]
    compose(*args, stdin=sql)
    print("role passwords set (local development values)")


def env_value(name: str) -> str:
    """A value from the local infra/docker/.env (created by setup)."""
    for line in (DOCKER / ".env").read_text(encoding="utf-8").splitlines():
        if line.startswith(f"{name}="):
            return line.split("=", 1)[1].strip()
    return ""


SEED_CODES = {  # psql variable -> development code (database/seed/dev_seed.sql)
    "h_class_9a": "RYB-4K2",
    "h_class_10b": "RYB-7Q9",
    "h_slip_2222": "DEVA-2222",
    "h_slip_3333": "DEVA-3333",
    "h_slip_4444": "DEVS-4444",
}


def seed() -> None:
    setup()  # makes sure the local CODE_PEPPER exists
    pepper = env_value("CODE_PEPPER").encode()
    sql = (ROOT / "database" / "seed" / "dev_seed.sql").read_bytes()
    args = ["exec", "-T", "db", "psql", "-q", "-v", "ON_ERROR_STOP=1", "-U", "rahyaab_admin", "-d", "rahyaab"]
    for var, code in SEED_CODES.items():  # the same keyed hash as rahyaab_api.codes.code_hash
        args += ["-v", f"{var}={hmac.new(pepper, code.encode(), hashlib.sha256).hexdigest()}"]
    compose(*args, stdin=sql)
    print("development seed loaded (class codes RYB-4K2 and RYB-7Q9; claim codes in database/seed/dev_seed.sql)")


def dev_content_loaded() -> bool:
    """Whether the development content pack (dev_seed.sql) is in the local database."""
    cmd = [which("docker") or "docker", "compose", "-p", "rahyaab-dev", "exec", "-T", "db", "psql", "-tA", "-U",
           "rahyaab_admin", "-d", "rahyaab", "-c", "SELECT count(*) FROM content_pack WHERE id = 'dev-2026.11.0'"]
    return subprocess.run(cmd, cwd=DOCKER, capture_output=True, text=True).stdout.strip() == "1"


def reset() -> None:
    """Delete the local database volume and rebuild it from scratch."""
    compose("--profile", "mailpit", "down", "-v", check=False)
    migrate()
    roles()
    seed()


def up() -> None:
    migrate()
    roles()
    compose("up", "-d", "--build", "api", "jobs", "mailpit")
    print("\nAPI:  http://localhost:8000/v1/health   docs: http://localhost:8000/v1/docs")
    print("Mail: http://localhost:8025   every invite, link and code (test messages only)")
    phone_reaches_api()


def phone_reaches_api() -> None:
    """Lets a connected emulator or USB phone reach the API at its own localhost:8000 (adb reverse).

    Docker publishes the API on 127.0.0.1 only, so the emulator's 10.0.2.2 alias cannot reach it, and the API
    is never exposed to the local network. Run `up` again after starting the emulator or plugging in a phone.
    """
    if not which("adb"):
        return
    devices = subprocess.run(["adb", "devices"], capture_output=True, text=True).stdout.splitlines()[1:]
    if not any(line.strip().endswith("device") for line in devices):
        print("No emulator or phone connected: start one, then run `python tools/dev.py up` again for the app.")
        return
    run(["adb", "reverse", "tcp:8000", "tcp:8000"], check=False)
    run(["adb", "reverse", "tcp:8081", "tcp:8081"], check=False)  # the app's code server (npx expo start)


def down() -> None:
    compose("--profile", "mailpit", "down")


def logs() -> None:
    compose("logs", "-f", "--tail", "100", "api", "jobs", check=False)


# ------------------------------------------------------------------ checks
def _uv(pkg: str, *args: str) -> None:
    need("uv", "Install it: https://docs.astral.sh/uv/ (or: pip install uv).")
    run(["uv", "run", *args], cwd=ROOT / "backend" / pkg)


def _pnpm(app: str, *args: str) -> None:
    need("pnpm", "Install it: corepack enable pnpm (Node.js 24).")
    run(["pnpm", *args], cwd=ROOT / "frontend" / app)


SKIPPED: list[str] = []  # what this run could not test; check() repeats it at the end (teammate audit F4)


def _skipped(what: str) -> None:
    SKIPPED.append(what)
    bar = "!" * 100
    print(f"\n{bar}\n!!  SKIPPED: {what}\n{bar}\n", flush=True)


def db_is_up(host: str = "127.0.0.1", port: int = 5432) -> bool:
    import socket

    try:
        with socket.create_connection((host, port), timeout=2):
            return True
    except OSError:
        return False


TEST_DB = "rahyaab_test"  # the tests' own database: your local data and the running worker are never touched


def _test_database() -> None:
    """A new, empty test database next to the local one, with every migration."""
    for sql in (f"DROP DATABASE IF EXISTS {TEST_DB} WITH (FORCE)", f"CREATE DATABASE {TEST_DB}"):
        compose("exec", "-T", "db", "psql", "-q", "-U", "rahyaab_admin", "-d", "postgres", "-c", sql)
    url = f"postgresql+psycopg://{{}}:{DEV_PW}@127.0.0.1:5432/{TEST_DB}"
    os.environ["DATABASE_URL"] = url.format("rahyaab_admin")
    try:
        _uv("api", "alembic", "upgrade", "head")
    finally:
        del os.environ["DATABASE_URL"]
    os.environ["TEST_DATABASE_URL"] = url.format("api_rw")
    os.environ["TEST_ADMIN_DATABASE_URL"] = url.format("rahyaab_admin")
    os.environ["TEST_JOBS_DATABASE_URL"] = url.format("jobs")


def test() -> None:
    # The API's database tests use the local Docker database when it is running, and skip otherwise.
    if not os.environ.get("TEST_DATABASE_URL") and not db_is_up():
        _skipped("the API's database tests (no PostgreSQL on localhost:5432; start it: python tools/dev.py up)")
    elif not os.environ.get("TEST_DATABASE_URL"):
        _test_database()
    for pkg in ("api", "scoring"):
        run(["uv", "sync", "--frozen"], cwd=ROOT / "backend" / pkg)
        _uv(pkg, "pytest", "-q", "-rs")
    _pnpm("dashboard", "install", "--frozen-lockfile")
    _pnpm("dashboard", "test")


def lint() -> None:
    for pkg in ("api", "scoring"):
        _uv(pkg, "ruff", "check", ".")
        _uv(pkg, "ruff", "format", "--check", ".")
        _uv(pkg, "mypy", "src")
    _pnpm("dashboard", "typecheck")
    _pnpm("mobile", "install", "--frozen-lockfile")
    _pnpm("mobile", "typecheck")
    _pnpm("mobile", "lint")
    _pnpm("mobile", "test")


def check() -> None:
    """Everything CI runs that works on your machine."""
    lint()
    test()
    run([sys.executable, "design/tokens/check_tokens.py"])
    run([sys.executable, "tools/docs_audit.py"])
    run([sys.executable, "tools/check_streams.py"])
    run([sys.executable, "tools/check_names.py"])
    run([sys.executable, "tools/check_courses.py"])
    run([sys.executable, "tools/check_stages.py"])
    run([sys.executable, "tools/check_concepts.py"])
    _pnpm("e2e", "install", "--frozen-lockfile")
    _pnpm("e2e", "typecheck")
    if api_is_up():
        e2e()
    else:
        _skipped("the Playwright browser tests (the API is not running; start it: python tools/dev.py up)")
    if SKIPPED:
        bar = "!" * 100
        print(f"\n{bar}\n!!  The checks passed, but NOT everything was tested:", flush=True)
        for what in SKIPPED:
            print(f"!!   - skipped {what}")
        print(f"{bar}")
    else:
        print("\nall local checks passed (database and browser tests included)")


def api_is_up(url: str = "http://localhost:8000/v1/health") -> bool:
    import urllib.request

    try:
        with urllib.request.urlopen(url, timeout=3) as answer:  # noqa: S310 - the local API only
            return bool(answer.status == 200)
    except OSError:
        return False


def e2e_seed() -> None:
    """Synthetic data for the browser tests (tools/e2e_seed.py). Playwright runs this before every suite."""
    env = {**os.environ, "PYTHONUTF8": "1"}
    env.setdefault("DATABASE_URL", f"postgresql+psycopg://rahyaab_admin:{DEV_PW}@127.0.0.1:5432/rahyaab")
    if not env.get("CODE_PEPPER"):
        setup()
        env["CODE_PEPPER"] = env_value("CODE_PEPPER")
    exe = which("uv") or "uv"
    code = subprocess.run([exe, "run", "python", str(ROOT / "tools" / "e2e_seed.py")], cwd=ROOT / "backend" / "api",
                          env=env).returncode
    if code:
        sys.exit(code)


def e2e() -> None:
    """The Playwright browser tests (frontend/e2e) against the API on :8000 and the dashboard dev server."""
    if not api_is_up():
        sys.exit("The API is not answering on http://localhost:8000. Start the stack: python tools/dev.py up")
    _pnpm("dashboard", "install", "--frozen-lockfile")
    _pnpm("e2e", "install", "--frozen-lockfile")
    _pnpm("e2e", "exec", "playwright", "install", "--only-shell", "chromium")
    _pnpm("e2e", "test")


def admin(args: list[str]) -> None:
    """Schools, licences, classes and codes in the LOCAL database (rahyaab_api/admin.py)."""
    setup()
    env = {
        **os.environ,
        "DATABASE_URL": f"postgresql+psycopg://rahyaab_admin:{DEV_PW}@127.0.0.1:5432/rahyaab",
        "CODE_PEPPER": env_value("CODE_PEPPER"),
    }
    exe = which("uv") or "uv"
    sys.exit(subprocess.run([exe, "run", "python", "-m", "rahyaab_api.admin", *args], cwd=ROOT / "backend" / "api",
                            env=env).returncode)


DEMO_STATE = ROOT / ".demo" / "demo.json"


def _read_demo_state() -> dict[str, object]:
    import json

    try:
        data = json.loads(DEMO_STATE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def _write_demo_state(state: dict[str, object]) -> None:
    """Writes .demo/demo.json (git-ignored), readable by its owner only where the OS supports it."""
    import json

    DEMO_STATE.parent.mkdir(exist_ok=True)
    DEMO_STATE.write_text(json.dumps(state, indent=2), encoding="utf-8")
    try:
        DEMO_STATE.chmod(0o600)
    except OSError:
        pass  # Windows: the file stays in your own user folder


def demo(args: list[str]) -> None:
    """The FYP-1 demo class (tools/demo_seed.py), made through the running API inside the api container.

    Options: --fresh (remove the demo students and forms, then make them again), --new-password (a new
    password for the demo teacher). The codes and the family link are printed; everything, including the demo
    teacher's password, is kept in the git-ignored .demo/demo.json. The password is never printed: open that
    file to read it. Like the secrets `setup` writes to infra/docker/.env, it is made here, on your computer.
    """
    if not api_is_up():
        sys.exit("The API is not answering on http://localhost:8000. Start the stack: python tools/dev.py up")
    state = _read_demo_state()
    teacher_secret = state.get("teacher_password")
    if "--new-password" in args or not isinstance(teacher_secret, str) or len(teacher_secret) < 12:
        teacher_secret = secrets.token_urlsafe(12)
    # Saved before seeding, so a run that fails halfway can never leave the teacher with an unknown password.
    _write_demo_state({**state, "teacher_password": teacher_secret})

    if not dev_content_loaded():
        seed()  # a new database: without the games' content pack the API rejects every answer

    script = (ROOT / "tools" / "demo_seed.py").read_bytes()
    docker = which("docker") or "docker"
    # `-e NAME` without a value passes the variable from this process's environment, so the password is not on
    # any command line (where other programs could list it).
    cmd = [docker, "compose", "-p", "rahyaab-dev", "exec", "-T",
           "-e", f"DATABASE_URL=postgresql+psycopg://rahyaab_admin:{DEV_PW}@db:5432/rahyaab",
           "-e", "DEMO_TEACHER_PASSWORD",
           "api", "python", "-", *[a for a in args if a != "--new-password"]]
    env = {**os.environ, "DEMO_TEACHER_PASSWORD": teacher_secret}
    result = subprocess.run(cmd, cwd=DOCKER, input=script, capture_output=True, env=env)
    lines = result.stdout.decode("utf-8", errors="replace").splitlines()
    print("\n".join(line for line in lines if not line.startswith("DEMO_JSON ")))

    import json

    data = next((line[len("DEMO_JSON "):] for line in lines if line.startswith("DEMO_JSON ")), None)
    if data:
        _write_demo_state({**json.loads(data), "teacher_password": teacher_secret})
        print(f"\nSaved to {DEMO_STATE.relative_to(ROOT)} (git-ignored): codes, family link, teacher password.")
    if result.returncode != 0:
        sys.stderr.write(result.stderr.decode("utf-8", errors="replace"))
        sys.exit(result.returncode)


COMMANDS = {f.__name__: f for f in (setup, db, migrate, roles, seed, reset, up, down, logs, test, lint, check, e2e, e2e_seed)}

if __name__ == "__main__":
    if len(sys.argv) >= 2 and sys.argv[1] == "admin":
        os.environ.setdefault("PYTHONUTF8", "1")
        admin(sys.argv[2:])
    if len(sys.argv) >= 2 and sys.argv[1] == "demo":
        os.environ.setdefault("PYTHONUTF8", "1")
        demo(sys.argv[2:])
        sys.exit(0)
    if len(sys.argv) != 2 or sys.argv[1] not in COMMANDS:
        print(__doc__)
        sys.exit(2)
    os.environ.setdefault("PYTHONUTF8", "1")
    COMMANDS[sys.argv[1]]()
