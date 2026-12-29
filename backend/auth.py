import hashlib
import secrets
import time
from contextvars import ContextVar
from threading import Lock

workspace = ContextVar("workspace", default="local-v2")
gemini_key = ContextVar("gemini_key", default=None)

TTL = 6 * 3600
COOKIE = "iris_session"
sessions = {}
lock = Lock()

def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()

def create_session(api_key):
    api_key = api_key.strip()
    if not 16 <= len(api_key) <= 256:
        raise ValueError("Invalid Gemini API key")
    now = time.time()
    with lock:
        for token, session in list(sessions.items()):
            if session["expires"] <= now:
                del sessions[token]
        if len(sessions) >= 12:
            raise RuntimeError("Workspace capacity reached")
        token = secrets.token_urlsafe(32)
        ws = f"guest-{int(now + TTL)}-{secrets.token_hex(16)}"
        sessions[digest(token)] = {
            "workspace": ws,
            "api_key": api_key,
            "expires": now + TTL
        }
        return token

def find_session(token):
    if not token or len(token) != 43:
        return None
    with lock:
        key = digest(token)
        session = sessions.get(key)
        if session and session["expires"] > time.time():
            return session.copy()
        sessions.pop(key, None)
        return None

def revoke_session(token):
    if token:
        with lock:
            sessions.pop(digest(token), None)

def expiration(ws):
    return int(ws.split("-")[1]) if ws.startswith("guest-") else None