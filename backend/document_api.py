from pathlib import Path
from sqlite3 import Error

from fastapi import APIRouter, UploadFile, File, HTTPException

from backend import database as db
from backend.documents import extract_sections, MAX_FILE_SIZE
from backend.graph_store import delete_document_graph

router = APIRouter(prefix="/api/documents", tags=["Documents"])

MEDIA_TYPES = {
    ".pdf": "application/pdf",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".txt": "text/plain"
}


@router.post("", status_code=201)
def upload_document(file: UploadFile = File(...)):
    filename = Path((file.filename or "").replace("\\", "/")).name
    extension = Path(filename).suffix.lower()

    if extension not in MEDIA_TYPES:
        raise HTTPException(415, "Unsupported file format")

    data = file.file.read(MAX_FILE_SIZE + 1)

    if not data:
        raise HTTPException(400, "Empty file")

    if len(data) > MAX_FILE_SIZE:
        raise HTTPException(413, "File exceeds 10 MB limit")

    try:
        sections = extract_sections(filename, data)
    except Exception:
        raise HTTPException(422, "Unable to extract readable document text")

    try:
        document_id = db.save_document(
            filename,
            MEDIA_TYPES[extension],
            len(data),
            sections
        )
    except ValueError:
        raise HTTPException(413, "Workspace document or chunk limit reached")
    except Error:
        raise HTTPException(503, "Document storage unavailable")

    return {
        "id": document_id,
        "filename": filename,
        "status": "processed"
    }


@router.get("")
def documents():
    return db.list_documents()


@router.get("/{document_id}")
def document_details(document_id: int):
    document = db.get_document(document_id)

    if document is None:
        raise HTTPException(404, "Document not found")

    return document


@router.delete("/{document_id}")
def remove_document(document_id: int):
    if db.get_document(document_id) is None:
        raise HTTPException(404, "Document not found")

    try:
        delete_document_graph(document_id)
    except Exception:
        raise HTTPException(
            503,
            "Graph cleanup failed. Document retained."
        )

    try:
        if not db.delete_document(document_id):
            raise HTTPException(404, "Document not found")

    except Error:
        raise HTTPException(
            503,
            "Document deletion failed. Graph can be rebuilt."
        )

    return {
        "status": "deleted",
        "graph_cleanup": "completed"
    }