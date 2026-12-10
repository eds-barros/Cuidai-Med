"""Aplicação principal FastAPI do CuidaíMed."""

from __future__ import annotations

from contextlib import asynccontextmanager
from typing import AsyncIterator

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import get_settings
from app.core.database import connect_db, disconnect_db
from app.routers import (
    appointments,
    audit,
    auth,
    clinics,
    dashboard,
    doctors,
    financial,
    medical_records,
    patients,
    prescriptions,
    procedures,
    specialties,
)


def create_app(*, manage_db_lifecycle: bool = True) -> FastAPI:
    settings = get_settings()
    settings.validate_production_security()

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        if manage_db_lifecycle:
            await connect_db()
        try:
            yield
        finally:
            if manage_db_lifecycle:
                await disconnect_db()

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description=(
            "API REST multi-clínica do CuidaíMed para gestão de médicos, pacientes, "
            "agenda de consultas, prontuário eletrônico mínimo e receita digital ICP-Brasil."
        ),
        docs_url=None if settings.is_production else "/docs",
        redoc_url=None if settings.is_production else "/redoc",
        openapi_url=None if settings.is_production else "/openapi.json",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Clinic-Id", "Accept"],
    )

    @app.middleware("http")
    async def add_security_headers(request: Request, call_next) -> Response:
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        response.headers["X-Permitted-Cross-Domain-Policies"] = "none"
        response.headers["Cache-Control"] = "no-store"
        if not request.url.path.startswith(("/docs", "/redoc", "/openapi.json")):
            response.headers["Content-Security-Policy"] = (
                "default-src 'none'; frame-ancestors 'none'"
            )
        if settings.is_production:
            response.headers["Strict-Transport-Security"] = (
                "max-age=63072000; includeSubDomains; preload"
            )
        return response

    @app.get("/health", tags=["Saúde"])
    async def health_check() -> dict[str, str]:
        return {"status": "ok", "service": settings.app_name}

    prefix = settings.api_v1_prefix
    app.include_router(auth.router, prefix=prefix)
    app.include_router(clinics.router, prefix=prefix)
    app.include_router(dashboard.router, prefix=prefix)
    app.include_router(audit.router, prefix=prefix)
    app.include_router(doctors.router, prefix=prefix)
    app.include_router(specialties.router, prefix=prefix)
    app.include_router(procedures.router, prefix=prefix)
    app.include_router(patients.router, prefix=prefix)
    app.include_router(appointments.router, prefix=prefix)
    app.include_router(medical_records.router, prefix=prefix)
    app.include_router(prescriptions.router, prefix=prefix)
    app.include_router(prescriptions.public_router, prefix=prefix)
    app.include_router(financial.router, prefix=prefix)

    return app


app = create_app()
