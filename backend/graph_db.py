import os
from pathlib import Path
from urllib.parse import urlparse, quote

import requests
from dotenv import load_dotenv
from backend.auth import workspace, expiration

load_dotenv(
    Path(__file__).resolve().parent.parent / ".env",
    interpolate=False
)

def run_query(statement, parameters=None):
    uri = os.getenv("NEO4J_URI", "")
    username = os.getenv("NEO4J_USERNAME")
    password = os.getenv("NEO4J_PASSWORD")
    database = os.getenv("NEO4J_DATABASE", "neo4j")
    host = urlparse(uri).hostname
    if not host or not username or not password:
        raise RuntimeError("Neo4j credentials not configured")
    if not host.endswith(".databases.neo4j.io"):
        raise RuntimeError("Invalid AuraDB hostname")
    url = f"https://{host}/db/{quote(database, safe='')}/query/v2"
    response = requests.post(
        url,
        auth=(username, password),
        json={
            "statement": statement,
            "parameters": {**(parameters or {}), "ws": workspace.get(), "expires": expiration(workspace.get())}
        },
        timeout=(10, 30),
        allow_redirects=False
    )
    if response.status_code not in (200, 202):
        raise RuntimeError(f"Neo4j HTTP error: {response.status_code}")
    result = response.json()
    if result.get("errors"):
        code = result["errors"][0].get("code", "Unknown")
        raise RuntimeError(f"Neo4j query failed: {code}")
    data = result.get("data", {})
    fields = data.get("fields", [])
    values = data.get("values", [])
    return [dict(zip(fields, row)) for row in values]

def test_connection():
    return run_query("RETURN 1 AS ready") == [{"ready": 1}]

if __name__ == "__main__":
    try:
        if not test_connection():
            raise RuntimeError("Unexpected query result")
        print("Neo4j connection successful")
        print("Connection method: HTTPS Query API")
        print("Knowledge graph database ready")
    except Exception as error:
        print("Connection failed:", type(error).__name__)
        raise SystemExit(1)