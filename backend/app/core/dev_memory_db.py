"""Adaptador em memória compatível com Prisma exclusivamente para testes e preview local sem PostgreSQL/Docker."""

from __future__ import annotations

import copy
import uuid
from datetime import datetime, timezone
from types import SimpleNamespace
from typing import Any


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


class InMemoryTable:
    def __init__(
        self, db: InMemoryPrisma, name: str, defaults: dict[str, Any] | None = None
    ):
        self.db = db
        self.name = name
        self.defaults = defaults or {}
        self.rows: list[dict[str, Any]] = []

    def _hydrate(
        self, row: dict[str, Any], include: dict[str, Any] | None = None
    ) -> _ModelNamespace:
        data = copy.deepcopy(row)
        ns = _ModelNamespace(**data)
        if include:
            self.db._attach_includes(self.name, ns, include)
        return ns

    async def create(
        self, *, data: dict[str, Any], include: dict[str, Any] | None = None
    ) -> _ModelNamespace:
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

    async def find_unique(
        self, *, where: dict[str, Any], include: dict[str, Any] | None = None
    ) -> _ModelNamespace | None:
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

    async def update_many(
        self,
        *,
        where: dict[str, Any] | None = None,
        data: dict[str, Any],
    ) -> int:
        updated = 0
        for row in self.rows:
            if _match_where(row, where):
                for k, v in data.items():
                    row[k] = _unwrap_json(v)
                row["updatedAt"] = datetime.now(timezone.utc)
                updated += 1
        return updated

    async def delete(self, *, where: dict[str, Any]) -> _ModelNamespace:
        for idx, row in enumerate(self.rows):
            if _match_where(row, where):
                removed = self.rows.pop(idx)
                return self._hydrate(removed, None)
        raise KeyError(f"Registro não encontrado em {self.name}: {where}")

    async def delete_many(self, *, where: dict[str, Any] | None = None) -> int:
        before = len(self.rows)
        self.rows = [r for r in self.rows if not _match_where(r, where)]
        return before - len(self.rows)


class InMemoryPrisma:
    def __init__(self) -> None:
        self._connected = False
        self.account = InMemoryTable(
            self, "account", {"isActive": True, "deactivatedAt": None}
        )
        self.clinic = InMemoryTable(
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
        self.user = InMemoryTable(
            self, "user", {"isActive": True, "deactivatedAt": None}
        )
        self.clinicmembership = InMemoryTable(
            self, "clinicmembership", {"isActive": True, "deactivatedAt": None}
        )
        self.refreshtoken = InMemoryTable(self, "refreshtoken", {"revokedAt": None})
        self.doctor = InMemoryTable(
            self,
            "doctor",
            {"userId": None, "phone": None, "isActive": True, "deactivatedAt": None},
        )
        self.specialty = InMemoryTable(
            self,
            "specialty",
            {"isActive": True, "deactivatedAt": None},
        )
        self.procedure = InMemoryTable(
            self,
            "procedure",
            {
                "category": "EXAME_LABORATORIAL",
                "defaultDurationMinutes": 30,
                "preparationNotes": None,
                "isActive": True,
                "deactivatedAt": None,
            },
        )
        self.clinicdoctor = InMemoryTable(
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
        self.patient = InMemoryTable(
            self,
            "patient",
            {
                "birthDate": None,
                "email": None,
                "isActive": True,
                "deactivatedAt": None,
            },
        )
        self.patientaddress = InMemoryTable(
            self,
            "patientaddress",
            {
                "label": "Residencial",
                "addressType": "RESIDENCIAL",
                "zipCode": None,
                "number": None,
                "complement": None,
                "neighborhood": None,
                "isPrimary": False,
            },
        )
        self.appointment = InMemoryTable(
            self,
            "appointment",
            {
                "type": "CONSULTA",
                "doctorId": None,
                "procedureId": None,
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
        self.medicalrecord = InMemoryTable(
            self, "medicalrecord", {"currentVersion": 1}
        )
        self.medicalrecordversion = InMemoryTable(
            self, "medicalrecordversion", {"changeReason": None}
        )
        self.patienthealthsummary = InMemoryTable(
            self, "patienthealthsummary", {"version": 1}
        )
        self.clinicaldocument = InMemoryTable(
            self,
            "clinicaldocument",
            {
                "appointmentId": None,
                "status": "EMITIDO",
                "cancelReason": None,
            },
        )
        self.examrequest = InMemoryTable(
            self,
            "examrequest",
            {
                "appointmentId": None,
                "urgency": "ROTINA",
                "status": "SOLICITADO",
                "cancelReason": None,
            },
        )
        self.clinicalreferral = InMemoryTable(
            self,
            "clinicalreferral",
            {
                "appointmentId": None,
                "priority": "ROTINA",
                "status": "ATIVO",
                "cancelReason": None,
            },
        )
        self.prescription = InMemoryTable(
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
        self.auditlog = InMemoryTable(
            self, "auditlog", {"userId": None, "metadata": None}
        )
        self.financialentry = InMemoryTable(
            self,
            "financialentry",
            {
                "counterparty": None,
                "status": "PENDENTE",
                "settledAt": None,
                "paymentMethod": None,
                "appointmentId": None,
                "patientId": None,
                "notes": None,
                "cancelReason": None,
                "cancelledAt": None,
            },
        )

    def is_connected(self) -> bool:
        return self._connected

    async def connect(self) -> None:
        self._connected = True

    async def disconnect(self) -> None:
        self._connected = False

    def _find_one_sync(
        self, table: InMemoryTable, where: dict[str, Any], nested: Any = None
    ) -> _ModelNamespace | None:
        nested_inc = nested.get("include") if isinstance(nested, dict) else None
        for row in table.rows:
            if _match_where(row, where):
                return table._hydrate(row, nested_inc)
        return None

    def _find_many_sync(
        self, table: InMemoryTable, where: dict[str, Any], nested: Any = None
    ) -> list[_ModelNamespace]:
        nested_inc = nested.get("include") if isinstance(nested, dict) else None
        return [table._hydrate(r, nested_inc) for r in table.rows if _match_where(r, where)]

    def _attach_includes(
        self, model_name: str, ns: _ModelNamespace, include: dict[str, Any]
    ) -> None:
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
                ns.clinic = self._find_one_sync(
                    self.clinic, {"id": ns.clinicId}, include["clinic"]
                )
            if include.get("user"):
                ns.user = self._find_one_sync(
                    self.user, {"id": ns.userId}, include["user"]
                )
        elif model_name == "clinicdoctor":
            if include.get("doctor"):
                ns.doctor = self._find_one_sync(
                    self.doctor, {"id": ns.doctorId}, include["doctor"]
                )
            if include.get("clinic"):
                ns.clinic = self._find_one_sync(
                    self.clinic, {"id": ns.clinicId}, include["clinic"]
                )
        elif model_name == "patient":
            if include.get("addresses"):
                ns.addresses = self._find_many_sync(
                    self.patientaddress, {"patientId": ns.id}, include["addresses"]
                )
        elif model_name == "appointment":
            if include.get("doctor"):
                ns.doctor = (
                    self._find_one_sync(self.doctor, {"id": ns.doctorId}, include["doctor"])
                    if getattr(ns, "doctorId", None)
                    else None
                )
            if include.get("procedure"):
                ns.procedure = (
                    self._find_one_sync(
                        self.procedure, {"id": ns.procedureId}, include["procedure"]
                    )
                    if getattr(ns, "procedureId", None)
                    else None
                )
            if include.get("patient"):
                ns.patient = self._find_one_sync(
                    self.patient, {"id": ns.patientId}, include["patient"]
                )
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
                    self.medicalrecordversion,
                    {"medicalRecordId": ns.id},
                    include["versions"],
                )
        elif model_name == "medicalrecordversion":
            if include.get("authorUser"):
                ns.authorUser = self._find_one_sync(
                    self.user, {"id": ns.authorUserId}, include["authorUser"]
                )
        elif model_name == "prescription":
            if include.get("clinic"):
                ns.clinic = self._find_one_sync(
                    self.clinic, {"id": ns.clinicId}, include["clinic"]
                )
            if include.get("doctor"):
                ns.doctor = self._find_one_sync(
                    self.doctor, {"id": ns.doctorId}, include["doctor"]
                )
            if include.get("patient"):
                ns.patient = self._find_one_sync(
                    self.patient, {"id": ns.patientId}, include["patient"]
                )
            if include.get("supersededBy"):
                ns.supersededBy = self._find_one_sync(
                    self.prescription, {"supersedesId": ns.id}, include["supersededBy"]
                )
            if include.get("supersedes") and getattr(ns, "supersedesId", None):
                ns.supersedes = self._find_one_sync(
                    self.prescription, {"id": ns.supersedesId}, include["supersedes"]
                )
        elif model_name == "financialentry":
            if include.get("patient"):
                ns.patient = (
                    self._find_one_sync(
                        self.patient, {"id": ns.patientId}, include["patient"]
                    )
                    if getattr(ns, "patientId", None)
                    else None
                )
            if include.get("appointment"):
                ns.appointment = (
                    self._find_one_sync(
                        self.appointment,
                        {"id": ns.appointmentId},
                        include["appointment"],
                    )
                    if getattr(ns, "appointmentId", None)
                    else None
                )
            if include.get("createdBy"):
                ns.createdBy = self._find_one_sync(
                    self.user, {"id": ns.createdById}, include["createdBy"]
                )
        elif model_name == "auditlog":
            if include.get("user"):
                ns.user = (
                    self._find_one_sync(self.user, {"id": ns.userId}, include["user"])
                    if getattr(ns, "userId", None)
                    else None
                )
