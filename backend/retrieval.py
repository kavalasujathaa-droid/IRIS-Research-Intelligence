import re
import struct
import heapq
from contextlib import closing

from backend.database import connect
from backend.embeddings import (
    embed_texts, similarity, DIMENSIONS, EMBEDDING_MODEL
)
from backend.vector_store import iter_indexed_chunks
from backend.graph_db import run_query

STOP_WORDS = {
    "what", "does", "the", "how", "who", "when",
    "where", "and", "are", "was", "for", "with",
    "from", "this", "that", "about", "which"
}


def keywords(text):
    return {
        word for word in re.findall(r"\w+", text.casefold())
        if len(word) >= 3 and word not in STOP_WORDS
    }


def score_chunk(row, query_vector, terms, distance=None):
    item = dict(row)
    vector = item.pop("vector", None)

    if isinstance(vector, bytes):
        vector = struct.unpack(f"<{DIMENSIONS}f", vector)

    semantic = max(0.0, similarity(query_vector, vector)) if vector else 0.0

    lexical = len(terms & keywords(item["text"])) / max(len(terms), 1)

    graph_score = 1 / (distance + 1) if distance is not None else 0.0

    item["vector_score"] = round(semantic, 4)
    item["keyword_score"] = round(lexical, 4)
    item["graph_score"] = round(graph_score, 4)

    item["score"] = round(
        0.70 * semantic +
        0.15 * lexical +
        0.15 * graph_score,
        4
    )

    return item


def retrieve(question, limit=5):
    if not question.strip() or len(question) > 2000:
        raise ValueError("Invalid question")

    if not 1 <= limit <= 10:
        raise ValueError("Invalid result limit")

    terms = keywords(question)
    query_vector = embed_texts([question], query=True)[0]

    ranked = heapq.nlargest(
        12,
        (
            score_chunk(row, query_vector, terms)
            for row in iter_indexed_chunks()
        ),
        key=lambda row: row["score"]
    )

    candidates = {
        row["chunk_id"]: row for row in ranked
    }

    seeds = [
        row["chunk_id"] for row in ranked[:3]
        if row["vector_score"] >= 0.45
    ]

    graph_available = True

    try:
        graph_rows = run_query("""
            MATCH (e:Entity {workspace: $ws})

            WHERE any(term IN $terms
                WHERE toLower(e.name) CONTAINS term)

                OR EXISTS {
                    MATCH (e)-[:SUPPORTED_BY]->(seed:SourceChunk {workspace: $ws})
                    WHERE seed.chunk_id IN $seeds
                }

            WITH e LIMIT 20

            MATCH p = (e)-[:RELATES_TO*0..2]-(n:Entity {workspace: $ws})
            WHERE all(node IN nodes(p) WHERE node.workspace = $ws)
              AND all(rel IN relationships(p) WHERE rel.workspace = $ws)
            MATCH (n)-[:SUPPORTED_BY]->(s:SourceChunk {workspace: $ws})

            RETURN s.chunk_id AS chunk_id,
                   min(length(p)) AS distance

            ORDER BY distance, chunk_id
            LIMIT 100
        """, {
            "terms": sorted(terms)[:16],
            "seeds": seeds
        })

    except Exception:
        graph_rows = []
        graph_available = False

    distances = {
        row["chunk_id"]: row["distance"]
        for row in graph_rows
    }

    if distances:
        placeholders = ",".join("?" for _ in distances)

        with closing(connect()) as conn:
            rows = conn.execute(f"""
                SELECT c.id AS chunk_id, c.document_id,
                       c.location, c.char_offset, c.text,
                       d.filename, e.vector
                FROM chunks c
                JOIN documents d ON d.id = c.document_id
                LEFT JOIN embeddings e
                    ON c.id = e.chunk_id
                    AND e.model = ?
                    AND e.dimensions = ?
                WHERE c.id IN ({placeholders})
            """, (
                EMBEDDING_MODEL, DIMENSIONS, *distances
            ))

            for row in rows:
                candidates[row["chunk_id"]] = score_chunk(
                    row, query_vector, terms,
                    distances[row["chunk_id"]]
                )

    sources = heapq.nlargest(
        limit,
        candidates.values(),
        key=lambda row: row["score"]
    )

    facts = []

    if graph_available and sources:
        try:
            facts = run_query("""
                MATCH (a:Entity {workspace: $ws})-[r:RELATES_TO {workspace: $ws}]->(b:Entity {workspace: $ws})
                WHERE r.chunk_id IN $ids

                RETURN a.name AS source,
                       r.kind AS relationship,
                       b.name AS target,
                       r.chunk_id AS chunk_id

                LIMIT 30
            """, {
                "ids": [row["chunk_id"] for row in sources]
            })

        except Exception:
            graph_available = False

    return {
        "question": question,
        "sources": sources,
        "graph_facts": facts,
        "graph_available": graph_available
    }