import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from types import SimpleNamespace

from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from backend import database as db, vector_store, extractor, rag, main
from backend.documents import extract_sections
from backend.embeddings import DIMENSIONS


class CoreTests(unittest.TestCase):
    def test_text_extraction(self):
        result = extract_sections("test.txt", b"IRIS AI")
        self.assertEqual(result[0]["text"], "IRIS AI")

    def test_invalid_file(self):
        with self.assertRaises(ValueError):
            extract_sections("test.exe", b"invalid")

    def test_chunk_overlap(self):
        chunks = list(db.split_sections([
            {"location": "Test", "text": "A" * 2000}
        ]))
        self.assertEqual([c[1] for c in chunks], [0, 850, 1700])

    def test_vector_storage_and_deletion(self):
        with TemporaryDirectory() as folder:
            with patch.object(db, "DB_PATH", Path(folder) / "test.db"):
                db.init_db()
                sections = extract_sections("test.txt", b"IRIS AI")
                doc = db.save_document("test.txt", "text/plain", 7, sections)
                vector = [1.0] + [0.0] * (DIMENSIONS - 1)
                with patch.object(vector_store, "embed_texts", return_value=[vector]) as mock:
                    self.assertEqual(vector_store.index_document(doc)["indexed"], 1)
                    self.assertEqual(vector_store.index_document(doc)["indexed"], 0)
                    mock.assert_called_once()
                self.assertEqual(len(list(vector_store.iter_indexed_chunks())), 1)
                self.assertTrue(db.delete_document(doc))
                self.assertEqual(list(vector_store.iter_indexed_chunks()), [])

    def test_invalid_graph(self):
        raw = '{"entities":[],"relationships":[{"source":"A","target":"B","type":"LINK"}]}'
        with patch.object(extractor, "generate_text", return_value=raw):
            with self.assertRaises(ValueError):
                extractor.extract_graph("Test")

    def test_citations(self):
        evidence = {"sources": [{"chunk_id": 1, "text": "IRIS AI"}],
                    "graph_facts": [], "graph_available": True}
        with patch.object(rag, "retrieve", return_value=evidence):
            raw = '{"answer":"IRIS AI","citation_ids":[99],"supported":true}'
            with patch.object(rag, "generate_text", return_value=raw):
                with self.assertRaises(ValueError):
                    rag.answer_question("What is IRIS?")
            raw = '{"answer":"Unknown","citation_ids":[],"supported":false}'
            with patch.object(rag, "generate_text", return_value=raw):
                self.assertFalse(rag.answer_question("Unknown")["supported"])

    def test_authentication(self):
        request = SimpleNamespace(url=SimpleNamespace(path="/api/graph"))
        with patch.object(main, "TOKEN", "test-secret"):
            with self.assertRaises(HTTPException) as error:
                main.require_access(request, None)
            self.assertEqual(error.exception.status_code, 401)
            valid = HTTPAuthorizationCredentials(scheme="Bearer", credentials="test-secret")
            self.assertIsNone(main.require_access(request, valid))