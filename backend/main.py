import os
import secrets

from contextlib import asynccontextmanager, closing
from sqlite3 import Error

from fastapi import FastAPI, HTTPException, Depends, Request
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from fastapi.middleware.cors import CORSMiddleware

from backend.database import connect, init_db
from backend.document_api import router as document_router
from backend.graph_api import router as graph_router
from backend.chat_api import router as chat_router, init_history
from backend.vector_store import init_vector_store
from backend.graph_db import test_connection

TOKEN = os.getenv("IRIS_API_TOKEN", "")
bearer = HTTPBearer(auto_error=False)


def require_access(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer)
):
    if request.url.path in {"/", "/api/health"}:
        return

    if not TOKEN:
        if request.client and request.client.host in {"127.0.0.1", "::1"}:
            return

        raise HTTPException(503, "API access not configured")

    if not credentials or not secrets.compare_digest(
        credentials.credentials, TOKEN
    ):
        raise HTTPException(401, "Invalid API access token")


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    init_vector_store()
    init_history()
    yield


app = FastAPI(
    title="IRIS AI",
    version="1.0.0",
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

app.include_router(document_router)
app.include_router(graph_router)
app.include_router(chat_router)


@app.get("/")
def home():
    return {
        "name": "IRIS AI",
        "status": "online"
    }


@app.get("/api/health")
def health():
    try:
        with closing(connect()) as conn:
            conn.execute("SELECT 1 FROM documents LIMIT 1")

        return {
            "backend": "healthy",
            "database": "connected",
            "version": "1.0.0"
        }

    except Error:
        raise HTTPException(
            status_code=503,
            detail="Database unavailable"
        )


@app.get("/api/graph/health", tags=["Knowledge Graph"])
def graph_health():
    try:
        if test_connection():
            return {"neo4j": "connected"}

    except Exception:
        pass

    raise HTTPException(503, "Neo4j unavailable")