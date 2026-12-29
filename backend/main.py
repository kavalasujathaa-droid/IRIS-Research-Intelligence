import os
import json
import secrets
import time
from collections import deque
from contextlib import asynccontextmanager, closing
from sqlite3 import Error

from fastapi import FastAPI, HTTPException, Depends, Request
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool
from google.genai import errors

from backend import auth
from backend.ai import generate_text
from backend.database import connect, init_db
from backend.document_api import router as document_router
from backend.graph_api import router as graph_router
from backend.chat_api import router as chat_router, init_history
from backend.vector_store import init_vector_store
from backend.graph_db import test_connection

TOKEN = os.getenv("IRIS_API_TOKEN", "")
bearer = HTTPBearer(auto_error=False)
attempts = deque()
active_writes = set()

def initialize_workspace():
    init_db()
    init_vector_store()
    init_history()

def require_access(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer)
):
    if request.url.path in {"/", "/api/health", "/api/session"}:
        return
    if getattr(getattr(request, "state", None), "byok", False):
        return
    if not TOKEN:
        raise HTTPException(503, "API access not configured")
    if not credentials or not secrets.compare_digest(
        credentials.credentials.encode(), TOKEN.encode()
    ):
        raise HTTPException(401, "Invalid API access token")

@asynccontextmanager
async def lifespan(app):
    initialize_workspace()
    yield

app = FastAPI(
    title="IRIS AI",
    version="1.1.0",
    lifespan=lifespan,
    dependencies=[Depends(require_access)]
)

origins = os.getenv(
    "IRIS_ALLOWED_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[x.strip() for x in origins.split(",") if x.strip()],
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE", "PATCH"],
    allow_headers=["Content-Type", "Authorization"]
)

@app.middleware("http")
async def bind_workspace(request: Request, call_next):
    header = request.headers.get("Authorization", "")
    token = header[7:] if header.startswith("Bearer ") else None
    session = auth.find_session(token)
    ready = os.getenv("IRIS_WORKSPACES_READY") == "1"
    request.state.byok = bool(session and ready)
    ws = session["workspace"] if request.state.byok else None
    write = request.method not in {"GET", "HEAD", "OPTIONS"}
    if ws and write and (ws in active_writes or len(active_writes) >= 3):
        return JSONResponse({"detail": "Workspace busy"}, 409)
    scope = auth.workspace.set(ws or "local-v2")
    key = auth.gemini_key.set(session["api_key"] if ws else None)
    if ws and write:
        active_writes.add(ws)
    try:
        response = await call_next(request)
        response.headers["Cache-Control"] = "private, no-store"
        return response
    finally:
        if ws and write:
            active_writes.discard(ws)
        auth.gemini_key.reset(key)
        auth.workspace.reset(scope)

@app.post("/api/session")
async def connect_gemini(request: Request):
    now = time.monotonic()
    while attempts and attempts[0] < now - 60:
        attempts.popleft()
    if len(attempts) >= 12:
        raise HTTPException(429, "Too many connection attempts")
    attempts.append(now)
    body = bytearray()
    async for chunk in request.stream():
        body.extend(chunk)
        if len(body) > 4096:
            raise HTTPException(413, "Request too large")
    try:
        api_key = json.loads(body)["api_key"].strip()
        if not 16 <= len(api_key) <= 256:
            raise ValueError()
    except (ValueError, KeyError, AttributeError, TypeError):
        raise HTTPException(400, "Invalid Gemini API key") from None
    context = auth.gemini_key.set(api_key)
    try:
        await run_in_threadpool(generate_text, "Reply only with OK.")
    except errors.APIError as error:
        status = error.code if error.code in (401, 403, 429) else 503
        raise HTTPException(status, "Gemini connection failed") from None
    except Exception:
        raise HTTPException(503, "Gemini connection failed") from None
    finally:
        auth.gemini_key.reset(context)
    if os.getenv("IRIS_WORKSPACES_READY") != "1":
        return {"key_valid": True, "connected": False}
    try:
        token = auth.create_session(api_key)
        session = auth.find_session(token)
        scope = auth.workspace.set(session["workspace"])
        try:
            await run_in_threadpool(initialize_workspace)
        finally:
            auth.workspace.reset(scope)
    except Exception:
        if "token" in locals():
            auth.revoke_session(token)
        raise HTTPException(503, "Workspace creation failed") from None
    return {"connected": True, "token": token}

@app.get("/api/session")
def session_status(request: Request):
    return {"connected": request.state.byok}

@app.delete("/api/session")
def disconnect(request: Request):
    header = request.headers.get("Authorization", "")
    if header.startswith("Bearer "):
        auth.revoke_session(header[7:])
    return {"connected": False}

app.include_router(document_router)
app.include_router(graph_router)
app.include_router(chat_router)

@app.get("/")
def home():
    return {"name": "IRIS AI", "status": "online"}

@app.get("/api/health")
def health():
    try:
        with closing(connect()) as conn:
            conn.execute("SELECT 1 FROM documents LIMIT 1")
        return {"backend": "healthy", "database": "connected", "version": "1.1.0"}
    except Error:
        raise HTTPException(503, "Database unavailable")

@app.get("/api/graph/health")
def graph_health():
    try:
        if test_connection():
            return {"neo4j": "connected"}
    except Exception:
        pass
    raise HTTPException(503, "Neo4j unavailable")