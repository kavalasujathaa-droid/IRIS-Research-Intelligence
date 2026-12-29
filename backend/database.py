import sqlite3
from pathlib import Path
from contextlib import closing

from backend.auth import workspace

DB_PATH = Path(__file__).resolve().parent.parent / "data" / "iris.db"

CHUNK_SIZE = 1000
CHUNK_OVERLAP = 150

def connect():
    ws = workspace.get()
    path = DB_PATH.parent / 'workspaces' / (ws + '.db') if ws.startswith('guest-') else DB_PATH
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn

def init_db():
    with closing(connect()) as conn, conn:
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS documents (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                filename TEXT NOT NULL,
                media_type TEXT NOT NULL,
                size_bytes INTEGER NOT NULL CHECK(size_bytes >= 0),
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            CREATE TABLE IF NOT EXISTS chunks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                document_id INTEGER NOT NULL,
                location TEXT NOT NULL,
                char_offset INTEGER NOT NULL,
                text TEXT NOT NULL,
                FOREIGN KEY(document_id)
                    REFERENCES documents(id) ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS idx_chunks_document
            ON chunks(document_id);
        """)

def split_sections(sections):
    for section in sections:
        text = section["text"]
        start = 0
        while start < len(text):
            yield (
                section["location"],
                start,
                text[start:start + CHUNK_SIZE]
            )
            if start + CHUNK_SIZE >= len(text):
                break
            start += CHUNK_SIZE - CHUNK_OVERLAP

def save_document(filename, media_type, size_bytes, sections):
    chunks = list(split_sections(sections))
    with closing(connect()) as conn, conn:
        if workspace.get().startswith("guest-"):
            conn.execute("BEGIN IMMEDIATE")
            docs, existing = conn.execute(
                "SELECT (SELECT count(*) FROM documents), (SELECT count(*) FROM chunks)"
            ).fetchone()
            if docs >= 5 or existing + len(chunks) > 100:
                raise ValueError("Workspace document or chunk limit reached")
        cursor = conn.execute("""
            INSERT INTO documents(filename, media_type, size_bytes)
            VALUES (?, ?, ?)
        """, (filename, media_type, size_bytes))
        document_id = cursor.lastrowid
        conn.executemany("""
            INSERT INTO chunks(document_id, location, char_offset, text)
            VALUES (?, ?, ?, ?)
        """, (
            (document_id, location, offset, text)
            for location, offset, text in chunks
        ))
        return document_id

def list_documents():
    with closing(connect()) as conn:
        rows = conn.execute("""
            SELECT d.*, (
                SELECT COUNT(*) FROM chunks
                WHERE document_id = d.id
            ) AS chunk_count
            FROM documents d
            ORDER BY d.id DESC
        """).fetchall()
        return [dict(row) for row in rows]

def get_document(document_id):
    with closing(connect()) as conn:
        row = conn.execute(
            "SELECT * FROM documents WHERE id = ?",
            (document_id,)
        ).fetchone()
        if not row:
            return None
        document = dict(row)
        document["chunks"] = [
            dict(chunk) for chunk in conn.execute(
                "SELECT * FROM chunks WHERE document_id = ? ORDER BY id",
                (document_id,)
            )
        ]
        return document

def delete_document(document_id):
    with closing(connect()) as conn, conn:
        cursor = conn.execute(
            "DELETE FROM documents WHERE id = ?",
            (document_id,)
        )
        return cursor.rowcount > 0

if __name__ == "__main__":
    init_db()
    print("IRIS database initialized successfully")
    print(DB_PATH)