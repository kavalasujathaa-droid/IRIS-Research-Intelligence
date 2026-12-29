import os
import math
from pathlib import Path

from dotenv import load_dotenv
from google import genai
from google.genai import types, errors

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

EMBEDDING_MODEL = "gemini-embedding-001"
DIMENSIONS = 768


def embed_texts(texts, query=False):
    if not 1 <= len(texts) <= 10:
        raise ValueError("Invalid embedding batch size")

    if any(not text.strip() or len(text) > 3000 for text in texts):
        raise ValueError("Invalid embedding text")

    api_key = os.getenv("GEMINI_API_KEY")

    if not api_key:
        raise RuntimeError("Gemini API key not configured")

    client = genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(
            timeout=60000,
            retry_options=types.HttpRetryOptions(
                attempts=2,
                http_status_codes=[503, 504]
            )
        )
    )

    try:
        response = client.models.embed_content(
            model=EMBEDDING_MODEL,
            contents=texts,
            config=types.EmbedContentConfig(
                task_type=(
                    "RETRIEVAL_QUERY" if query
                    else "RETRIEVAL_DOCUMENT"
                ),
                output_dimensionality=DIMENSIONS
            )
        )

        embeddings = response.embeddings or []

        if len(embeddings) != len(texts):
            raise RuntimeError("Embedding count mismatch")

        vectors = []

        for embedding in embeddings:
            values = embedding.values or []

            if len(values) != DIMENSIONS:
                raise RuntimeError("Invalid embedding dimensions")

            norm = math.sqrt(sum(value * value for value in values))

            if not math.isfinite(norm) or norm == 0:
                raise RuntimeError("Invalid embedding vector")

            vectors.append([value / norm for value in values])

        return vectors

    finally:
        client.close()


def similarity(a, b):
    if len(a) != len(b):
        raise ValueError("Vector dimensions mismatch")

    return sum(x * y for x, y in zip(a, b))


if __name__ == "__main__":
    try:
        documents = embed_texts([
            "IRIS AI generates knowledge graphs.",
            "Bananas are a type of fruit."
        ])

        query_vector = embed_texts([
            "What does IRIS AI generate?"
        ], query=True)[0]

        first = similarity(query_vector, documents[0])
        second = similarity(query_vector, documents[1])

        print("Embedding connection successful")
        print("Vector dimensions:", len(query_vector))
        print("Relevant document score:", round(first, 4))
        print("Unrelated document score:", round(second, 4))
        print("Similarity test passed:", first > second)

    except errors.APIError as error:
        print("Embedding API error:", error.code)
        raise SystemExit(1)