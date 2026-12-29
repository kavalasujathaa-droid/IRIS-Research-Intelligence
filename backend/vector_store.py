import struct
from contextlib import closing

from backend.database import connect, get_document
from backend.embeddings import (
    embed_texts, EMBEDDING_MODEL, DIMENSIONS
)


def init_vector_store():
    with closing(connect()) as conn, conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS embeddings (
                chunk_id INTEGER PRIMARY KEY,
                model TEXT NOT NULL,
                dimensions INTEGER NOT NULL,
                vector BLOB NOT NULL,
                FOREIGN KEY(chunk_id)
                    REFERENCES chunks(id) ON DELETE CASCADE
            )
        """)


def index_document(document_id, limit=10):
    if not 1 <= limit <= 10:
        raise ValueError("Invalid batch size")

    if get_document(document_id) is None:
        raise ValueError("Document not found")

    init_vector_store()

    with closing(connect()) as conn:
        rows = conn.execute("""
            SELECT id, text
            FROM chunks
            WHERE document_id = ?
              AND id NOT IN (
                  SELECT chunk_id FROM embeddings
                  WHERE model = ? AND dimensions = ?
              )
            ORDER BY id
            LIMIT ?
        """, (
            document_id, EMBEDDING_MODEL,
            DIMENSIONS, limit
        )).fetchall()

    indexed = 0

    if rows:
        vectors = embed_texts([row["text"] for row in rows])

        with closing(connect()) as conn, conn:
            for row, vector in zip(rows, vectors):
                packed = struct.pack(f"<{DIMENSIONS}f", *vector)

                cursor = conn.execute("""
                    INSERT INTO embeddings
                        (chunk_id, model, dimensions, vector)
                    SELECT id, ?, ?, ?
                    FROM chunks
                    WHERE id = ? AND document_id = ? AND text = ?
                    ON CONFLICT(chunk_id) DO UPDATE SET
                        model = excluded.model,
                        dimensions = excluded.dimensions,
                        vector = excluded.vector
                """, (
                    EMBEDDING_MODEL, DIMENSIONS, packed,
                    row["id"], document_id, row["text"]
                ))

                indexed += cursor.rowcount

    with closing(connect()) as conn:
        remaining = conn.execute("""
            SELECT COUNT(*) FROM chunks
            WHERE document_id = ?
              AND id NOT IN (
                  SELECT chunk_id FROM embeddings
                  WHERE model = ? AND dimensions = ?
              )
        """, (
            document_id, EMBEDDING_MODEL, DIMENSIONS
        )).fetchone()[0]

    return {
        "document_id": document_id,
        "indexed": indexed,
        "remaining": remaining,
        "complete": remaining == 0
    }


def iter_indexed_chunks():
    init_vector_store()

    with closing(connect()) as conn:
        rows = conn.execute("""
            SELECT c.id AS chunk_id, c.document_id,
                   c.location, c.char_offset, c.text,
                   d.filename, e.vector
            FROM embeddings e
            JOIN chunks c ON c.id = e.chunk_id
            JOIN documents d ON d.id = c.document_id
            WHERE e.model = ? AND e.dimensions = ?
        """, (EMBEDDING_MODEL, DIMENSIONS))

        for row in rows:
            item = dict(row)
            item["vector"] = struct.unpack(
                f"<{DIMENSIONS}f", item["vector"]
            )
            yield item