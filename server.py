"""Local, real-time 1:N criminal identification server."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from http.cookies import SimpleCookie
from pathlib import Path
from datetime import datetime, timezone
from urllib.parse import parse_qs, urlparse
import base64
from cryptography.fernet import Fernet, InvalidToken
import hashlib
import hmac
import json
import math
import os
import secrets
import sqlite3
import time

ROOT = Path(__file__).parent.resolve()
DB_PATH = ROOT / "access.db"
MAX_BODY = 1_000_000
SESSION_COOKIE = "casebook_session"
SESSIONS = {}
LOGIN_NAME = os.environ.get("CASEBOOK_ADMIN_USER", "admin")
PASSWORD_CONFIGURED = bool(os.environ.get("CASEBOOK_ADMIN_PASSWORD"))
LOGIN_PASSWORD = os.environ.get("CASEBOOK_ADMIN_PASSWORD") or secrets.token_urlsafe(18)
PASSWORD_SALT = secrets.token_bytes(16)
PASSWORD_HASH = hashlib.pbkdf2_hmac("sha256", LOGIN_PASSWORD.encode(), PASSWORD_SALT, 240_000)
MATCH_DISTANCE_THRESHOLD = 0.55

_RAW_SECRET = os.environ.get("CASEBOOK_SECRET_KEY") or f"{LOGIN_NAME}:{LOGIN_PASSWORD}:casebook-v1"
_FERNET_KEY = base64.urlsafe_b64encode(hashlib.sha256(_RAW_SECRET.encode("utf-8")).digest())
_CIPHER = Fernet(_FERNET_KEY)


def protect_template(raw):
    return _CIPHER.encrypt(raw)


def unprotect_template(encrypted):
    try:
        return _CIPHER.decrypt(encrypted)
    except InvalidToken as exc:
        raise RuntimeError("Unable to decrypt biometric template with current server key.") from exc

class ClosingConnection(sqlite3.Connection):
    def __exit__(self, exc_type, exc_value, traceback):
        try:
            return super().__exit__(exc_type, exc_value, traceback)
        finally:
            self.close()


def connect():
    conn = sqlite3.connect(DB_PATH, timeout=10, factory=ClosingConnection)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")

def setup_database():
    with connect() as db:
        db.execute("""CREATE TABLE IF NOT EXISTS registered_users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT NOT NULL UNIQUE,
            full_name TEXT NOT NULL,
            email TEXT NOT NULL DEFAULT '',
            department TEXT NOT NULL DEFAULT '',
            crime TEXT NOT NULL DEFAULT '',
            case_reference TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'Wanted',
            consent INTEGER NOT NULL DEFAULT 1,
            consented_at TEXT,
            template BLOB,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL)""")
        for col, definition in [
            ("crime", "TEXT NOT NULL DEFAULT ''"),
            ("case_reference", "TEXT NOT NULL DEFAULT ''"),
            ("status", "TEXT NOT NULL DEFAULT 'Wanted'")
        ]:
            try:
                db.execute(f"ALTER TABLE registered_users ADD COLUMN {col} {definition}")
            except sqlite3.OperationalError:
                pass
        db.execute("""CREATE TABLE IF NOT EXISTS verification_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER REFERENCES registered_users(id) ON DELETE SET NULL,
            claimed_user_id TEXT NOT NULL,
            outcome TEXT NOT NULL,
            reason TEXT NOT NULL,
            created_at TEXT NOT NULL)""")
        db.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_unique_id_nocase ON registered_users(user_id COLLATE NOCASE)")
        db.execute("CREATE INDEX IF NOT EXISTS idx_users_search ON registered_users(user_id,full_name,crime)")
        db.execute("CREATE INDEX IF NOT EXISTS idx_verify_history_created ON verification_history(created_at DESC)")


def clean_template(value):
    if not isinstance(value, list) or len(value) != 128:
        raise ValueError("A valid face template is required (128 values).")
    result = []
    for item in value:
        if isinstance(item, bool) or not isinstance(item, (int, float)) or not math.isfinite(item) or abs(item) > 10:
            raise ValueError("Face template contains an invalid value.")
        result.append(float(item))
    return result


def user_json(row):
    keys = row.keys()
    return {
        "id": row["id"],
        "userId": row["user_id"],
        "fullName": row["full_name"],
        "crime": row["crime"] if "crime" in keys and row["crime"] else row["email"],
        "caseReference": row["case_reference"] if "case_reference" in keys and row["case_reference"] else row["department"],
        "status": row["status"] if "status" in keys and row["status"] else "Wanted",
        "email": row["email"],
        "department": row["department"],
        "consent": bool(row["consent"]),
        "consentedAt": row["consented_at"],
        "hasTemplate": bool(row["template"]),
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
    }


def auth_session(handler):
    cookie = SimpleCookie(handler.headers.get("Cookie", ""))
    token = cookie.get(SESSION_COOKIE).value if cookie.get(SESSION_COOKIE) else ""
    expiry = SESSIONS.get(token, 0)
    if expiry < time.time():
        SESSIONS.pop(token, None)
        return False
    SESSIONS[token] = time.time() + 8 * 60 * 60
    return True


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def send_json(self, code, payload, headers=None):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if headers:
            for key, value in headers.items():
                self.send_header(key, value)
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            raise ValueError("Invalid content length.")
        if length <= 0 or length > MAX_BODY:
            raise ValueError("Request body is empty or too large.")
        try:
            value = json.loads(self.rfile.read(length).decode("utf-8"))
        except (json.JSONDecodeError, UnicodeDecodeError):
            raise ValueError("Request must contain valid JSON.")
        if not isinstance(value, dict):
            raise ValueError("Request must be a JSON object.")
        return value

    def guarded(self):
        if auth_session(self):
            return True
        self.send_json(401, {"error": "Sign in required."})
        return False
    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/api/health":
            try:
                with connect() as db:
                    db.execute("SELECT 1").fetchone()
                return self.send_json(200, {"status": "ok", "database": "connected", "templateProtection": "Windows DPAPI" if os.name == "nt" else "unavailable"})
            except sqlite3.Error:
                return self.send_json(503, {"status": "error", "database": "unavailable"})
        if path.startswith("/api/") and not self.guarded():
            return
        try:
            if path == "/api/session":
                return self.send_json(200, {"user": LOGIN_NAME})
            if path == "/api/users":
                q = parse_qs(urlparse(self.path).query).get("q", [""])[0].strip()
                with connect() as db:
                    rows = db.execute("SELECT * FROM registered_users WHERE user_id LIKE ? OR full_name LIKE ? OR crime LIKE ? OR case_reference LIKE ? OR status LIKE ? ORDER BY full_name COLLATE NOCASE", tuple([f"%{q}%"] * 5)).fetchall()
                return self.send_json(200, [user_json(row) for row in rows])
            if path == "/api/dashboard":
                with connect() as db:
                    users = db.execute("SELECT COUNT(*) FROM registered_users").fetchone()[0]
                    enrolled = db.execute("SELECT COUNT(*) FROM registered_users WHERE template IS NOT NULL").fetchone()[0]
                    verified = db.execute("SELECT COUNT(*) FROM verification_history WHERE outcome='verified'").fetchone()[0]
                    failed = db.execute("SELECT COUNT(*) FROM verification_history WHERE outcome<>'verified'").fetchone()[0]
                    recent = [dict(r) for r in db.execute("SELECT claimed_user_id,outcome,reason,created_at FROM verification_history ORDER BY id DESC LIMIT 10")]
                    recent_records = [user_json(r) for r in db.execute("SELECT * FROM registered_users ORDER BY id DESC LIMIT 8")]
                return self.send_json(200, {"users": users, "enrolled": enrolled, "verified": verified, "failed": failed, "recent": recent, "recentRecords": recent_records})
            if path == "/api/verifications":
                with connect() as db:
                    rows = [dict(r) for r in db.execute("SELECT claimed_user_id,outcome,reason,created_at FROM verification_history ORDER BY id DESC LIMIT 200")]
                return self.send_json(200, rows)
            return super().do_GET()
        except sqlite3.Error:
            return self.send_json(500, {"error": "Database operation failed."})

    def do_POST(self):
        path = urlparse(self.path).path
        try:
            data = self.read_json()
        except ValueError as exc:
            return self.send_json(400, {"error": str(exc)})
        if path == "/api/login":
            supplied = hashlib.pbkdf2_hmac("sha256", str(data.get("password", "")).encode(), PASSWORD_SALT, 240_000)
            if not hmac.compare_digest(str(data.get("username", "")), LOGIN_NAME) or not hmac.compare_digest(PASSWORD_HASH, supplied):
                return self.send_json(401, {"error": "Account ID or password is incorrect."})
            token = secrets.token_urlsafe(32)
            SESSIONS[token] = time.time() + 8 * 60 * 60
            return self.send_json(200, {"user": LOGIN_NAME}, {"Set-Cookie": f"{SESSION_COOKIE}={token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800"})
        if path == "/api/logout":
            cookie = SimpleCookie(self.headers.get("Cookie", ""))
            morsel = cookie.get(SESSION_COOKIE)
            if morsel:
                SESSIONS.pop(morsel.value, None)
            return self.send_json(200, {"ok": True}, {"Set-Cookie": f"{SESSION_COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0"})
        if not self.guarded():
            return
        try:
            if path == "/api/users":
                user_id = str(data.get("userId", "")).strip()
                full_name = str(data.get("fullName", "")).strip()
                crime = str(data.get("crime", data.get("email", ""))).strip()
                case_ref = str(data.get("caseReference", data.get("department", ""))).strip()
                status = str(data.get("status", "Wanted")).strip() or "Wanted"
                if not user_id or not full_name:
                    raise ValueError("Criminal ID and full name are required.")
                template = clean_template(data.get("template"))
                encrypted = protect_template(json.dumps(template, separators=(",", ":")).encode())
                stamp = now()
                with connect() as db:
                    cur = db.execute("INSERT INTO registered_users(user_id,full_name,email,department,crime,case_reference,status,consent,consented_at,template,created_at,updated_at) VALUES(?,?,?,?,?,?,?,1,?,?,?,?)", (user_id, full_name, crime, case_ref, crime, case_ref, status, stamp, encrypted, stamp, stamp))
                    row = db.execute("SELECT * FROM registered_users WHERE id=?", (cur.lastrowid,)).fetchone()
                return self.send_json(201, user_json(row))
            if path == "/api/identify":
                return self.identify_1_to_n(data)
            return self.send_json(404, {"error": "Endpoint not found."})
        except ValueError as exc:
            return self.send_json(400, {"error": str(exc)})
        except sqlite3.IntegrityError:
            return self.send_json(409, {"error": "That Criminal ID is already registered."})
        except (sqlite3.Error, OSError, RuntimeError) as exc:
            return self.send_json(503, {"error": f"Secure storage is unavailable: {exc}"})

    def identify_1_to_n(self, data):
        try:
            query = clean_template(data.get("template"))
        except ValueError as exc:
            return self.send_json(400, {"error": str(exc)})
        best_row = None
        best_distance = float("inf")
        with connect() as db:
            rows = db.execute("SELECT * FROM registered_users WHERE template IS NOT NULL").fetchall()
            for row in rows:
                try:
                    reference = json.loads(unprotect_template(row["template"]).decode())
                    distance = math.sqrt(sum((a - b) ** 2 for a, b in zip(query, reference)))
                    if distance < best_distance:
                        best_distance = distance
                        best_row = row
                except Exception:
                    continue
            is_match = best_row is not None and best_distance < MATCH_DISTANCE_THRESHOLD
            confidence = max(0, min(100, round((1.0 - best_distance) * 100, 1))) if best_row else 0
            if not data.get("silent"):
                db.execute(
                    "INSERT INTO verification_history(user_id,claimed_user_id,outcome,reason,created_at) VALUES(?,?,?,?,?)",
                    (
                        best_row["id"] if is_match else None,
                        best_row["user_id"] if is_match else "UNKNOWN",
                        "verified" if is_match else "not-verified",
                        f"1:N Match ({confidence}%)" if is_match else "No matching record",
                        now(),
                    ),
                )
        if is_match:
            return self.send_json(200, {"matched": True, "message": f"MATCH FOUND: {best_row['full_name']} ({best_row['user_id']})", "distance": round(best_distance, 4), "confidence": confidence, "user": user_json(best_row)})
        return self.send_json(200, {"matched": False, "message": "No matching criminal record found.", "distance": round(best_distance, 4) if best_row else None, "confidence": confidence, "user": None})

    def do_PUT(self):
        if not self.guarded():
            return
        path = urlparse(self.path).path
        if not path.startswith("/api/users/"):
            return self.send_json(404, {"error": "Endpoint not found."})
        try:
            record_id = int(path.rsplit("/", 1)[1])
            data = self.read_json()
            user_id = str(data.get("userId", "")).strip()
            full_name = str(data.get("fullName", "")).strip()
            crime = str(data.get("crime", data.get("email", ""))).strip()
            case_ref = str(data.get("caseReference", data.get("department", ""))).strip()
            status = str(data.get("status", "Wanted")).strip() or "Wanted"
            if not user_id or not full_name:
                raise ValueError("Criminal ID and full name are required.")
            encrypted = None
            if data.get("template") is not None:
                template = clean_template(data.get("template"))
                encrypted = protect_template(json.dumps(template, separators=(",", ":")).encode())
            with connect() as db:
                if encrypted is not None:
                    cur = db.execute("UPDATE registered_users SET user_id=?,full_name=?,crime=?,case_reference=?,status=?,email=?,department=?,template=?,updated_at=? WHERE id=?", (user_id, full_name, crime, case_ref, status, crime, case_ref, encrypted, now(), record_id))
                else:
                    cur = db.execute("UPDATE registered_users SET user_id=?,full_name=?,crime=?,case_reference=?,status=?,email=?,department=?,updated_at=? WHERE id=?", (user_id, full_name, crime, case_ref, status, crime, case_ref, now(), record_id))
                if not cur.rowcount:
                    return self.send_json(404, {"error": "Record not found."})
                row = db.execute("SELECT * FROM registered_users WHERE id=?", (record_id,)).fetchone()
            return self.send_json(200, user_json(row))
        except ValueError as exc:
            return self.send_json(400, {"error": str(exc)})
        except sqlite3.IntegrityError:
            return self.send_json(409, {"error": "That Criminal ID is already registered."})
        except (sqlite3.Error, OSError, RuntimeError) as exc:
            return self.send_json(503, {"error": f"Secure storage is unavailable: {exc}"})

    def do_DELETE(self):
        if not self.guarded():
            return
        path = urlparse(self.path).path
        if not path.startswith("/api/users/"):
            return self.send_json(404, {"error": "Endpoint not found."})
        try:
            record_id = int(path.rsplit("/", 1)[1])
            with connect() as db:
                cur = db.execute("DELETE FROM registered_users WHERE id=?", (record_id,))
            if not cur.rowcount:
                return self.send_json(404, {"error": "Record not found."})
            return self.send_json(200, {"deleted": True})
        except ValueError:
            return self.send_json(400, {"error": "Invalid record ID."})
        
        except sqlite3.Error:
            return self.send_json(500, {"error": "Database operation failed."})


if __name__ == "__main__":
    setup_database()
    host = os.environ.get("CASEBOOK_HOST", "0.0.0.0")
    port = int(os.environ.get("PORT", os.environ.get("CASEBOOK_PORT", "8002")))
    server = ThreadingHTTPServer((host, port), Handler)
    print(f"Casebook 1:N Criminal ID server running on http://{host}:{server.server_port}")
    print("Template protection: Fernet AES-128")
    print(f"Login account: {LOGIN_NAME} (password configured in CASEBOOK_ADMIN_PASSWORD)" if PASSWORD_CONFIGURED else f"One-time local login for {LOGIN_NAME}; password (keep private): {LOGIN_PASSWORD}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
