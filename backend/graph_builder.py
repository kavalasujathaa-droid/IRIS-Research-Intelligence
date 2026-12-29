from backend.database import get_document
from backend.extractor import extract_graph


def build_document_graph(document_id, offset=0, limit=3):
    if offset < 0 or not 1 <= limit <= 10:
        raise ValueError("Invalid batch configuration")

    document = get_document(document_id)

    if document is None:
        raise ValueError("Document not found")

    chunks = document["chunks"]
    entities = {}
    relationships = {}

    batch = chunks[offset:offset + limit]

    for chunk in batch:
        graph = extract_graph(chunk["text"])

        citation = {
            "document_id": document_id,
            "chunk_id": chunk["id"],
            "location": chunk["location"],
            "char_offset": chunk["char_offset"]
        }

        for entity in graph["entities"]:
            key = entity["name"].casefold()

            if key not in entities:
                entities[key] = {
                    **entity,
                    "sources": []
                }

            entities[key]["sources"].append(citation)

        for relation in graph["relationships"]:
            source = entities[relation["source"].casefold()]["name"]
            target = entities[relation["target"].casefold()]["name"]

            key = (source.casefold(), target.casefold(), relation["type"])

            if key not in relationships:
                relationships[key] = {
                    "source": source,
                    "target": target,
                    "type": relation["type"],
                    "sources": []
                }

            relationships[key]["sources"].append(citation)

    next_offset = offset + len(batch)

    return {
        "document_id": document_id,
        "filename": document["filename"],
        "entities": list(entities.values()),
        "relationships": list(relationships.values()),
        "processed_chunks": len(batch),
        "total_chunks": len(chunks),
        "has_more": next_offset < len(chunks),
        "next_offset": next_offset
    }