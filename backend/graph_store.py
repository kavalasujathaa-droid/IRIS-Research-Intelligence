from backend.graph_db import run_query

def init_graph():
    run_query("CREATE CONSTRAINT entity_key IF NOT EXISTS FOR (e:Entity) REQUIRE e.key IS UNIQUE")
    run_query("CREATE CONSTRAINT source_chunk_id IF NOT EXISTS FOR (s:SourceChunk) REQUIRE s.id IS UNIQUE")

def save_graph(graph):
    entities = [{**e, "key": e["name"].casefold()} for e in graph["entities"]]
    relationships = [
        {**r, "source_key": r["source"].casefold(), "target_key": r["target"].casefold()}
        for r in graph["relationships"]
    ]
    return run_query("""
        CALL {
            UNWIND $entities AS item
            MERGE (e:Entity {key: $ws + ':' + item.key})
            ON CREATE SET e.workspace = $ws, e.local_key = item.key,
                          e.name = item.name, e.type = item.type, e.expires_at = $expires
            WITH e, item
            UNWIND item.sources AS source
            MERGE (s:SourceChunk {id: $ws + ':' + toString(source.chunk_id)})
            SET s.workspace = $ws, s.chunk_id = source.chunk_id, s.expires_at = $expires,
                s.document_id = source.document_id, s.location = source.location,
                s.char_offset = source.char_offset
            MERGE (e)-[:SUPPORTED_BY]->(s)
            RETURN count(*) AS entity_mentions
        }
        CALL {
            UNWIND $relationships AS item
            MATCH (a:Entity {key: $ws + ':' + item.source_key, workspace: $ws})
            MATCH (b:Entity {key: $ws + ':' + item.target_key, workspace: $ws})
            WITH a, b, item
            UNWIND item.sources AS source
            MERGE (a)-[r:RELATES_TO {workspace: $ws, kind: item.type,
                                     chunk_id: source.chunk_id}]->(b)
            SET r.document_id = source.document_id
            RETURN count(*) AS relationship_mentions
        }
        RETURN entity_mentions, relationship_mentions
    """, {"entities": entities, "relationships": relationships})

def delete_document_graph(document_id):
    return run_query("""
        OPTIONAL MATCH (e:Entity {workspace: $ws})-[:SUPPORTED_BY]->
            (s:SourceChunk {workspace: $ws, document_id: $document_id})
        WITH collect(DISTINCT e.key) AS affected
        CALL {
            MATCH (:Entity {workspace: $ws})-[r:RELATES_TO {
                workspace: $ws, document_id: $document_id}]->(:Entity {workspace: $ws})
            DELETE r
            RETURN count(*) AS relationships_deleted
        }
        CALL {
            MATCH (s:SourceChunk {workspace: $ws, document_id: $document_id})
            DETACH DELETE s
            RETURN count(*) AS sources_deleted
        }
        CALL (affected) {
            UNWIND affected AS key
            MATCH (e:Entity {workspace: $ws, key: key})
            WHERE NOT EXISTS { MATCH (e)--() }
            DELETE e
            RETURN count(*) AS entities_deleted
        }
        RETURN relationships_deleted, sources_deleted, entities_deleted
    """, {"document_id": document_id})
