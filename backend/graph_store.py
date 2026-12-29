from backend.graph_db import run_query


def init_graph():
    run_query("""
        CREATE CONSTRAINT entity_key IF NOT EXISTS
        FOR (e:Entity) REQUIRE e.key IS UNIQUE
    """)

    run_query("""
        CREATE CONSTRAINT source_chunk_id IF NOT EXISTS
        FOR (s:SourceChunk) REQUIRE s.id IS UNIQUE
    """)


def save_graph(graph):
    entities = [
        {**entity, "key": entity["name"].casefold()}
        for entity in graph["entities"]
    ]

    relationships = [
        {
            **relation,
            "source_key": relation["source"].casefold(),
            "target_key": relation["target"].casefold()
        }
        for relation in graph["relationships"]
    ]

    return run_query("""
        CALL {
            UNWIND $entities AS item

            MERGE (e:Entity {key: item.key})
            ON CREATE SET e.name = item.name,
                          e.type = item.type

            WITH e, item
            UNWIND item.sources AS source

            MERGE (s:SourceChunk {id: source.chunk_id})
            SET s.document_id = source.document_id,
                s.location = source.location,
                s.char_offset = source.char_offset

            MERGE (e)-[:SUPPORTED_BY]->(s)

            RETURN count(*) AS entity_mentions
        }

        CALL {
            UNWIND $relationships AS item

            MATCH (a:Entity {key: item.source_key})
            MATCH (b:Entity {key: item.target_key})

            WITH a, b, item
            UNWIND item.sources AS source

            MERGE (a)-[r:RELATES_TO {
                kind: item.type,
                chunk_id: source.chunk_id
            }]->(b)

            SET r.document_id = source.document_id

            RETURN count(*) AS relationship_mentions
        }

        RETURN entity_mentions, relationship_mentions
    """, {
        "entities": entities,
        "relationships": relationships
    })


def delete_document_graph(document_id):
    return run_query("""
        OPTIONAL MATCH
            (e:Entity)-[:SUPPORTED_BY]->
            (s:SourceChunk {document_id: $document_id})

        WITH collect(DISTINCT e.key) AS affected

        CALL {
            MATCH ()-[r:RELATES_TO {
                document_id: $document_id
            }]->()

            DELETE r
            RETURN count(*) AS relationships_deleted
        }

        CALL {
            MATCH (s:SourceChunk {
                document_id: $document_id
            })

            DETACH DELETE s
            RETURN count(*) AS sources_deleted
        }

        CALL (affected) {
            UNWIND affected AS key
            MATCH (e:Entity {key: key})

            WHERE NOT EXISTS {
                MATCH (e)--()
            }

            DELETE e
            RETURN count(*) AS entities_deleted
        }

        RETURN relationships_deleted,
               sources_deleted,
               entities_deleted
    """, {"document_id": document_id})