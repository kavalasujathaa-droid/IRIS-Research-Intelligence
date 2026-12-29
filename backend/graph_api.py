import json

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field, ConfigDict

from backend.database import get_document
from backend.graph_db import run_query
from backend.graph_builder import build_document_graph
from backend.graph_store import save_graph

router = APIRouter(prefix="/api/graph", tags=["Knowledge Graph"])


class EntityEdit(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    id: str = Field(min_length=1, max_length=120)
    label: str = Field(min_length=1, max_length=120)
    type: str = Field(min_length=1, max_length=60)


class RelationshipEdit(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    source: str = Field(min_length=1, max_length=120)
    target: str = Field(min_length=1, max_length=120)
    kind: str = Field(min_length=1, max_length=60)
    label: str = Field(min_length=1, max_length=60)


@router.get("")
def read_graph(
    search: str = Query(default="", max_length=100),
    limit: int = Query(default=100, ge=1, le=250)
):
    try:
        nodes = run_query("""
            MATCH (e:Entity {workspace: $ws})
            WHERE ($search = ""
                OR toLower(e.name) CONTAINS $search
                OR toLower(e.display_name) CONTAINS $search
                OR EXISTS {
                    MATCH (e)-[:RELATES_TO {workspace: $ws}]-(n:Entity {workspace: $ws})
                    WHERE toLower(n.name) CONTAINS $search
                })
            WITH e ORDER BY e.local_key LIMIT $limit
            OPTIONAL MATCH (e)-[:SUPPORTED_BY]->(s:SourceChunk {workspace: $ws})
            RETURN e.local_key AS id,
                   coalesce(e.display_name, e.name) AS label,
                   coalesce(e.display_type, e.type) AS type,
                   e.name AS original_label,
                   collect(DISTINCT s.chunk_id) AS source_ids
        """, {
            "search": search.strip().lower(),
            "limit": limit
        })

        edges = run_query("""
            MATCH (a:Entity {workspace: $ws})-[r:RELATES_TO {workspace: $ws}]->(b:Entity {workspace: $ws})
            WHERE a.local_key IN $ids AND b.local_key IN $ids
            RETURN a.local_key AS source,
                   b.local_key AS target,
                   r.kind AS kind,
                   coalesce(head(collect(r.display_label)), r.kind) AS label,
                   collect(DISTINCT r.chunk_id) AS source_ids
            LIMIT 2000
        """, {"ids": [node["id"] for node in nodes]})

        for edge in edges:
            edge["id"] = json.dumps([
                edge["source"],
                edge["kind"],
                edge["target"]
            ])

        return {
            "nodes": nodes,
            "edges": edges,
            "node_count": len(nodes),
            "edge_count": len(edges)
        }

    except Exception:
        raise HTTPException(503, "Graph database unavailable")


@router.post("/documents/{document_id}/build")
def build_graph(
    document_id: int,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=3, ge=1, le=10)
):
    if get_document(document_id) is None:
        raise HTTPException(404, "Document not found")

    try:
        graph = build_document_graph(document_id, offset, limit)
        saved = save_graph(graph)

        return {
            "status": "saved",
            "document_id": document_id,
            "processed_chunks": graph["processed_chunks"],
            "total_chunks": graph["total_chunks"],
            "has_more": graph["has_more"],
            "next_offset": graph["next_offset"],
            "saved": saved
        }

    except Exception:
        raise HTTPException(503, "Graph generation failed")


@router.patch("/entities")
def edit_entity(edit: EntityEdit):
    try:
        rows = run_query("""
            MATCH (e:Entity {workspace: $ws, local_key: $id})
            SET e.display_name = $label,
                e.display_type = $type
            RETURN e.local_key AS id
        """, edit.model_dump())

    except Exception:
        raise HTTPException(503, "Entity update failed")

    if not rows:
        raise HTTPException(404, "Entity not found")

    return {"status": "updated", "id": edit.id}


@router.patch("/relationships")
def edit_relationship(edit: RelationshipEdit):
    try:
        rows = run_query("""
            MATCH (a:Entity {workspace: $ws, local_key: $source})
                -[r:RELATES_TO {workspace: $ws, kind: $kind}]->
                (b:Entity {workspace: $ws, local_key: $target})
            SET r.display_label = $label
            RETURN count(r) AS updated
        """, edit.model_dump())

    except Exception:
        raise HTTPException(503, "Relationship update failed")

    if not rows or not rows[0]["updated"]:
        raise HTTPException(404, "Relationship not found")

    return {"status": "updated"}