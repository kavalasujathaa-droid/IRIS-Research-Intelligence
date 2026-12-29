# IRIS — Research Intelligence

IRIS is a knowledge graph-powered AI research application
that transforms documents into connected knowledge and
generates evidence-based answers using hybrid retrieval.

## Features

- PDF, DOCX and TXT document processing
- AI-powered entity and relationship extraction
- Interactive 3D knowledge graph
- Vector, keyword and graph-based hybrid retrieval
- Source-grounded AI answers with citations
- Entity and relationship display editing
- Research history
- Secure bearer-token authentication
- Responsive Emerald Luxe interface

## Technology Stack

Frontend: React, Vite, Three.js, Lucide
Backend: Python, FastAPI, Uvicorn
Database: SQLite and Neo4j Aura
AI Provider: Google Gemini
Architecture: GraphRAG

## Local Setup

1. Create a Python 3.11 virtual environment.
2. Install backend/requirements.txt.
3. Copy .env.example to .env and configure credentials.
4. Start the FastAPI backend.
5. Install frontend dependencies using npm ci.
6. Start the frontend using npm run dev.
7. Connect using your configured IRIS access token.

## Testing

Backend:
    python -m unittest discover -s tests -v

Frontend:
    npm test

Production frontend build:
    npm run build

## Project Status

Version: 1.0.0

The local MVP has passed 13 automated tests and live
document, graph, retrieval and authentication checks.

Production deployment requires secure environment
configuration and persistent storage planning.

## Security

API credentials and private documents must not be committed
to the repository. The frontend keeps the access token
in browser memory for the connected session only.

## Author

Kolusu Poorna Sai Rahul
