"""FastAPI entry point."""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import CORS_ORIGINS
from app.routers import (appointments, appointments_manage, auth, billing, containers, customs, gate_in, gate_out,
                         health, lookups, release, users)

app = FastAPI(title="Dry Port Container Yard API", version="0.4.0")

# CORS: lets the Next.js app on http://localhost:3000 call this API.
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router)
app.include_router(auth.router)
app.include_router(containers.router)
app.include_router(gate_in.router)
app.include_router(customs.router)
app.include_router(appointments.router)
app.include_router(release.router)
app.include_router(users.router)
app.include_router(lookups.router)
app.include_router(appointments_manage.router)
app.include_router(billing.router)
app.include_router(gate_out.router)
