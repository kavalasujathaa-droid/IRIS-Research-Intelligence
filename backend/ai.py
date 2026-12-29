import os
from pathlib import Path
from dotenv import load_dotenv
from google import genai
from google.genai import types, errors
from backend.auth import workspace, gemini_key

load_dotenv(Path(__file__).resolve().parent.parent / ".env", interpolate=False)

MODEL = os.getenv("GEMINI_MODEL", "gemini-3.1-flash-lite")
ALLOWED_MODELS = {
    "gemini-3.8-flash",
    "gemini-3.1-flash-lite"
}

def get_api_key():
    key = gemini_key.get()
    if key:
        return key
    if workspace.get() == "local-v2":
        key = os.getenv("GEMINI_API_KEY", "").strip()
        if key:
            return key
    raise RuntimeError("Gemini API key not connected")

def generate_text(prompt):
    if MODEL not in ALLOWED_MODELS:
        raise RuntimeError("Model not approved")
    client = genai.Client(
        api_key=get_api_key(),
        http_options=types.HttpOptions(
            timeout=60000,
            retry_options=types.HttpRetryOptions(
                attempts=2,
                initial_delay=2,
                max_delay=5,
                http_status_codes=[503, 504]
            )
        )
    )
    try:
        response = client.models.generate_content(
            model=MODEL,
            contents=prompt,
            config=types.GenerateContentConfig(max_output_tokens=1024)
        )
        if not response.text:
            raise RuntimeError("Empty AI response")
        return response.text
    finally:
        client.close()

if __name__ == "__main__":
    try:
        print("Connecting to:", MODEL)
        print("AI Response:", generate_text("Reply with exactly: IRIS AI is online."))
        print("Gemini connection successful")
    except errors.APIError as error:
        print("Gemini API error:", error.code)
        raise SystemExit(1)
    except Exception as error:
        print("Connection failed:", type(error).__name__)
        raise SystemExit(1)