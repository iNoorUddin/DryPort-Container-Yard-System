"""Reads settings from the .env file."""
import os

from dotenv import load_dotenv

load_dotenv()  # finds backend/.env

DATABASE_URL = os.getenv("DATABASE_URL")
if not DATABASE_URL:
    raise RuntimeError("DATABASE_URL is missing. Copy .env.example to .env and fill it in.")

# Several addresses can be given, separated by commas.
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",")]