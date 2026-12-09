"""Fixtures e cliente Prisma em memória fiel ao schema para testes end-to-end da API."""

from __future__ import annotations

import copy
import uuid
from datetime import datetime, timezone
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
import pytest_asyncio

from app.core.database import get_db
from app.main import create_app


def _unwrap_json(value: Any) -> Any:
    if hasattr(value, "data") and type(value).__name__ == "Json":
        return copy.deepcopy(value.data)
    return copy.deepcopy(value)


def _match_where(record: dict[str, Any], where: dict[str, Any] | None) -> bool:
    if not where:
        return True
    for key, condition in where.items():
        val = record.get(key)
        if isinstance(condition, dict):
            if "not" in condition and val == condition["not"]:
                return False
            if "in" in condition and val not in condition["in"]:
                return False
            if "gte" in condition and (val is None or val < condition["gte"]):
                return False
            if "gt" in condition and (val is None or val <= condition["gt"]):
                return False
            if "lt" in condition and (val is None or val >= condition["lt"]):
                return False
            if "lte" in condition and (val is None or val > condition["lte"]):
                return False
        else:
            if val != condition:
                return False
    return True


class _ModelNamespace(SimpleNamespace):
    pass


class FakeTable:
    def __init__(self, db: FakePrisma, name: str, defaults: dict[str, Any] | None = None):
        self.db = db
        self.name = name
        self.defaults = defaults or {}
        self.rows: list[dict[str, Any]] = []

    def _hydrate(self, row: dict[str, Any], include: dict[str, Any] | None = None) -> _ModelNamespace:
        data = copy.deepcopy(row)
        ns = _ModelNamespace(**data)
        if include:
            self.db._attach_includes(self.name, ns, include)
        return ns

    async def create(self, *, data: dict[str, Any], include: dict[str, Any] | None = None) -> _ModelNamespace:
        now = datetime.now(timezone.utc)
        row: dict[str, Any] = {
            "id": str(uuid.uuid4()),
            "createdAt": now,
            "updatedAt": now,
        }
        for k, v in self.defaults.items():
            row[k] = copy.deepcopy(v)
        for k, v in data.items():
            row[k] = _unwrap_json(v)
        self.rows.append(row)
        return self._hydrate(row, include)

    async def find_unique(self, *, where: dict[str, Any], include: dict[str, Any] | None = None) -> _ModelNamespace | None:
        return await self.find_first(where=where, include=include)

    async def find_first(
        self,
        *,
        where: dict[str, Any] | None = None,
        include: dict[str, Any] | None = None,
        order: dict[str, str] | None = None,
    ) -> _ModelNamespace | None:
        items = await self.find_many(where=where, include=include, order=order, take=1)
        return items[0] if items else None

    async def find_many(
        self,
        *,
        where: dict[str, Any] | None = None,
        include: dict[str, Any] | None = None,
        order: dict[str, str] | None = None,
        take: int | None = None,
    ) -> list[_ModelNamespace]:
        matched = [r for r in self.rows if _match_where(r, where)]
        if order:
            for field, direction in reversed(list(order.items())):
                matched.sort(
                    key=lambda r: (r.get(field) is None, r.get(field)),
                    reverse=(direction == "desc"),
                )
        if take is not None:
            matched = matched[:take]
        return [self._hydrate(r, include) for r in matched]

    async def update(
        self,
        *,
        where: dict[str, Any],
        data: dict[str, Any],
        include: dict[str, Any] | None = None,
    ) -> _ModelNamespace:
        for row in self.rows:
            if _match_where(row, where):
                for k, v in data.items():
                    row[k] = _unwrap_json(v)
                row["updatedAt"] = datetime.now(timezone.utc)
                return self._hydrate(row, include)
        raise KeyError(f"Registro não encontrado em {self.name}: {where}")

    async def count(self, *, where: dict[str, Any] | None = None) -> int:
        return sum(1 for r in self.rows if _match_where(r, where))


class FakePrisma:
    def __init__(self) -> None:
        self.account = FakeTable(self, "account", {"isActive": True, "deactivatedAt": None})
        self.clinic = FakeTable(
            self,
            "clinic",
            {
                "phone": None,
                "timezone": "America/Sao_Paulo",
                "reminderChannel": "WHATSAPP",
                "reminderHoursBefore": 24,
                "isActive": True,
                "deactivatedAt": None,
            },
        )
        self.user = FakeTable(self, "user", {"isActive": True, "deactivatedAt": None})
        self.clinicmembership = FakeTable(
            self, "clinicmembership", {"isActive": True, "deactivatedAt": None}
        )
        self.refreshtoken = FakeTable(self, "refreshtoken", {"revokedAt": None})
        self.doctor = FakeTable(
            self, "doctor", {"userId": None, "phone": None, "isActive": True, "deactivatedAt": None}
        )
        self.clinicdoctor = FakeTable(
            self,
            "clinicdoctor",
            {
                "defaultSlotMinutes": 30,
                "workingDays": [1, 2, 3, 4, 5],
                "workStartTime": "08:00",
                "workEndTime": "18:00",
                "isActive": True,
                "deactivatedAt": None,
            },
        )
        self.patient = FakeTable(
            self,
            "patient",
            {"birthDate": None, "email": None, "isActive": True, "deactivatedAt": None},
        )
        self.appointment = FakeTable(
            self,
            "appointment",
            {
                "status": "AGENDADA",
                "cancelReason": None,
                "cancelledAt": None,
                "cancelledById": None,
                "confirmedAt": None,
                "confirmedById": None,
                "confirmationNote": None,
                "reminderChannel": "NONE",
                "reminderScheduledFor": None,
                "reminderSentAt": None,
                "reminderStatus": "NAO_APLICAVEL",
                "notes": None,
            },
        )
        self.medicalrecord = FakeTable(self, "medicalrecord", {"currentVersion": 1})
        self.medicalrecordversion = FakeTable(
            self, "medicalrecordversion", {"changeReason": None}
        )
        self.prescription = FakeTable(
            self,
            "prescription",
            {
                "status": "RASCUNHO",
                "contentHash": None,
                "verificationCode": None,
                "signatureProvider": None,
                "signatureExternalId": None,
                "signatureCertificateInfo": None,
                "signaturePayload": None,
                "signedAt": None,
                "supersedesId": None,
            },
        )
        self.auditlog = FakeTable(self, "auditlog", {"userId": None, "metadata": None})

    def _find_one_sync(self, table: FakeTable, where: dict[str, Any], nested: Any = None) -> _ModelNamespace | None:
        nested_inc = nested.get("include") if isinstance(nested, dict) else None
        for row in table.rows:
            if _match_where(row, where):
                return table._hydrate(row, nested_inc)
        return None

    def _find_many_sync(self, table: FakeTable, where: dict[str, Any], nested: Any = None) -> list[_ModelNamespace]:
        nested_inc = nested.get("include") if isinstance(nested, dict) else None
        return [table._hydrate(r, nested_inc) for r in table.rows if _match_where(r, where)]

    def _attach_includes(self, model_name: str, ns: _ModelNamespace, include: dict[str, Any]) -> None:
        if model_name == "user":
            if include.get("memberships"):
                ns.memberships = self._find_many_sync(
                    self.clinicmembership, {"userId": ns.id}, include["memberships"]
                )
            if include.get("doctorProfile"):
                ns.doctorProfile = self._find_one_sync(
                    self.doctor, {"userId": ns.id}, include["doctorProfile"]
                )
        elif model_name == "clinicmembership":
            if include.get("clinic"):
                ns.clinic = self._find_one_sync(self.clinic, {"id": ns.clinicId}, include["clinic"])
            if include.get("user"):
                ns.user = self._find_one_sync(self.user, {"id": ns.userId}, include["user"])
        elif model_name == "clinicdoctor":
            if include.get("doctor"):
                ns.doctor = self._find_one_sync(self.doctor, {"id": ns.doctorId}, include["doctor"])
            if include.get("clinic"):
                ns.clinic = self._find_one_sync(self.clinic, {"id": ns.clinicId}, include["clinic"])
        elif model_name == "appointment":
            if include.get("doctor"):
                ns.doctor = self._find_one_sync(self.doctor, {"id": ns.doctorId}, include["doctor"])
            if include.get("patient"):
                ns.patient = self._find_one_sync(self.patient, {"id": ns.patientId}, include["patient"])
            if include.get("medicalRecord"):
                ns.medicalRecord = self._find_one_sync(
                    self.medicalrecord, {"appointmentId": ns.id}, include["medicalRecord"]
                )
            if include.get("prescriptions"):
                ns.prescriptions = self._find_many_sync(
                    self.prescription, {"appointmentId": ns.id}, include["prescriptions"]
                )
        elif model_name == "medicalrecord":
            if include.get("authorDoctor"):
                ns.authorDoctor = self._find_one_sync(
                    self.doctor, {"id": ns.authorDoctorId}, include["authorDoctor"]
                )
            if include.get("appointment"):
                ns.appointment = self._find_one_sync(
                    self.appointment, {"id": ns.appointmentId}, include["appointment"]
                )
            if include.get("versions"):
                ns.versions = self._find_many_sync(
                    self.medicalrecordversion, {"medicalRecordId": ns.id}, include["versions"]
                )
        elif model_name == "medicalrecordversion":
            if include.get("authorUser"):
                ns.authorUser = self._find_one_sync(
                    self.user, {"id": ns.authorUserId}, include["authorUser"]
                )
        elif model_name == "prescription":
            if include.get("supersededBy"):
                ns.supersededBy = self._find_one_sync(
                    self.prescription, {"supersedesId": ns.id}, include["supersededBy"]
                )
            if include.get("supersedes") and getattr(ns, "supersedesId", None):
                ns.supersedes = self._find_one_sync(
                    self.prescription, {"id": ns.supersedesId}, include["supersedes"]
                )
        elif model_name == "auditlog":
            if include.get("user"):
                ns.user = (
                    self._find_one_sync(self.user, {"id": ns.userId}, include["user"])
                    if getattr(ns, "userId", None)
                    else None
                )


@pytest.fixture
def fake_db() -> FakePrisma:
    return FakePrisma()


@pytest_asyncio.fixture
async def client(fake_db: FakePrisma):
    app = create_app(manage_db_lifecycle=False)
    app.dependency_overrides[get_db] = lambda: fake_db
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as ac:
        yield ac


def auth_headers(token: str, clinic_id: str | None = None) -> dict[str, str]:
    headers = {"Authorization": f"Bearer {token}"}
    if clinic_id:
        headers["X-Clinic-Id"] = clinic_id
    return headers
