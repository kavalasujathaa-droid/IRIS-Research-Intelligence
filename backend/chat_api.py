import json
from contextlib import closing

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field, ConfigDict

from backend.database import connect, get_document
from backend.vector_store import index_document
from backend.rag import answer_question

router = APIRouter(tags=["GraphRAG"])


class ChatRequest(BaseModel):
    model_config = ConfigDict(
        str_strip_whitespace=True, extra="forbid"
    )

    question: str = Field(min_length=1, max_length=2000)


def init_history():
    with closing(connect()) as conn, conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS chat_history (
                id INTEGER PRIMARY KEY,
                question TEXT NOT NULL,
                answer TEXT NOT NULL,
                supported INTEGER NOT NULL,
                citation_refs TEXT NOT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
        """)


@router.post("/api/documents/{document_id}/index")
def index_vectors(
    document_id: int,
    limit: int = Query(default=10, ge=1, le=10)
):
    if get_document(document_id) is None:
        raise HTTPException(404, "Document not found")

    try:
        return index_document(document_id, limit)

    except Exception:
        raise HTTPException(503, "Vector indexing failed")


@router.post("/api/chat")
def ask(request: ChatRequest):
    try:
        result = answer_question(request.question)

        references = [
            {
                "document_id": source["document_id"],
                "chunk_id": source["chunk_id"]
            }
            for source in result["citations"]
        ]

        init_history()

        with closing(connect()) as conn, conn:
            cursor = conn.execute("""
                INSERT INTO chat_history
                    (question, answer, supported, citation_refs)
                VALUES (?, ?, ?, ?)
            """, (
                result["question"],
                result["answer"],
                int(result["supported"]),
                json.dumps(references)
            ))

            result["history_id"] = cursor.lastrowid

        return result

    except Exception:
        raise HTTPException(503, "AI answer generation failed")


@router.get("/api/chat/history")
def history(limit: int = Query(default=50, ge=1, le=100)):
    init_history()

    with closing(connect()) as conn:
        rows = conn.execute("""
            SELECT * FROM chat_history
            ORDER BY id DESC LIMIT ?
        """, (limit,)).fetchall()

        result = []

        for row in rows:
            item = dict(row)
            item["supported"] = bool(item["supported"])
            item["citation_refs"] = json.loads(item["citation_refs"])
            result.append(item)

        return result


@router.delete("/api/chat/history/{history_id}")
def delete_history(history_id: int):
    init_history()

    with closing(connect()) as conn, conn:
        cursor = conn.execute(
            "DELETE FROM chat_history WHERE id = ?",
            (history_id,)
        )

        if not cursor.rowcount:
            raise HTTPException(404, "History not found")

    return {"status": "deleted"}