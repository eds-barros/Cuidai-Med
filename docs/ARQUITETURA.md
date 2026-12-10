# Arquitetura Técnica — CuidaíMed

Documentação completa da arquitetura do **CuidaíMed**, cobrindo topologia de serviços, modelagem relacional (Prisma + PostgreSQL), isolamento multi-clínica (RN-00), segurança/LGPD (RN-01 a RN-03), fluxos críticos, camadas de integração isoladas e catálogo completo de endpoints REST.

---

## 1. Visão Geral da Arquitetura (Contêineres)

```mermaid
flowchart LR
    User["Usuário (Desktop / Tablet / Celular)"] --> FE["Frontend Web\nNext.js 15 + TypeScript + Tailwind\n(:3007)"]
    PublicUser["Paciente / Farmácia\n(QR Code Público)"] --> FE
    FE -->|"HTTPS/HTTP REST + JWT + X-Clinic-Id"| BE["Backend API REST\nPython 3.12 + FastAPI\n(:8007/api/v1)"]
    BE -->|"Prisma ORM (prisma-client-py)"| DB[("PostgreSQL 16\n(:5432)")]
    BE -->|"Interface SignatureProvider (RN-52)"| ICP["Adaptador ICP-Brasil em Nuvem\n(MockICPBrasil / Vidaas / BirdID / SafeID)"]
    BE -->|"Interface ReminderProvider (RN-46)"| REM["Adaptador de Lembretes\n(MockReminder / WhatsApp / E-mail / SMS)"]
```

### Estrutura do Repositório

```text
CuidaíMed/
├── docker-compose.yml              # Orquestração PostgreSQL + Backend + Frontend
├── .env.example                    # Modelo de variáveis de ambiente
├── README.md                       # Guia rápido de uso, links e execução
├── docs/
│   ├── ARQUITETURA.md              # Este documento (arquitetura, diagramas e API)
│   ├── LINKS_E_ACESSOS.md          # URLs, portas, credenciais demo e guias de acesso
│   └── PREMISSAS_SUPOR.md          # Premissas [SUPOR] confirmadas e perguntas em aberto
├── backend/
│   ├── Dockerfile                  # Imagem Python 3.12 + Prisma Client Python
│   ├── entrypoint.sh               # prisma migrate deploy + seed idempotente + uvicorn
│   ├── requirements.txt            # Dependências Python pinadas
│   ├── prisma/
│   │   ├── schema.prisma           # Schema oficial PostgreSQL (13 modelos + 7 enums)
│   │   └── migrations/             # Migrações SQL versionadas
│   ├── app/
│   │   ├── main.py                 # App FastAPI, CORS, cabeçalhos de segurança e rotas
│   │   ├── seed.py                 # Seed idempotente (2 clínicas, 4 usuários, exemplos)
│   │   ├── core/                   # config, security (JWT/Argon2/RBAC), crypto (AES-256-GCM), audit, validators, database
│   │   ├── schemas/                # Contratos Pydantic v2 (pt-BR)
│   │   ├── routers/                # auth, clinics, audit, doctors, patients, appointments, medical_records, prescriptions
│   │   └── services/
│   │       ├── signature/          # Camada isolada ICP-Brasil (RN-52)
│   │       └── reminder/           # Camada isolada de lembretes (RN-46)
│   └── tests/                      # Suíte pytest cobrindo RN-00 a RN-64
└── frontend/
    ├── Dockerfile                  # Build standalone otimizado Next.js
    ├── src/
    │   ├── app/
    │   │   ├── login/              # Autenticação e criação de conta/clínica
    │   │   ├── verificar-receita/  # Página pública de autenticidade via QR Code (RN-55)
    │   │   └── (app)/              # Área autenticada: agenda, médicos, pacientes, prontuário, receitas, clínica/auditoria
    │   ├── components/             # AppShell responsivo/acessível e Modal ARIA
    │   ├── lib/                    # api.ts (JWT auto-refresh), auth-context.tsx, formatters.ts, types.ts
    │   └── __tests__/              # Testes unitários Vitest
```

---

## 2. Modelo de Dados (Prisma + PostgreSQL)

O schema está definido em [`backend/prisma/schema.prisma`](../backend/prisma/schema.prisma) com migração inicial versionada em [`backend/prisma/migrations/20261209000000_init/migration.sql`](../backend/prisma/migrations/20261209000000_init/migration.sql).

```mermaid
erDiagram
    Account ||--o{ Clinic : possui
    Account ||--o{ User : possui
    Account ||--o{ Doctor : possui
    Clinic ||--o{ ClinicMembership : possui
    User ||--o{ ClinicMembership : participa
    User ||--o{ RefreshToken : emite
    User ||--o| Doctor : perfil_medico
    Clinic ||--o{ ClinicDoctor : vincula
    Doctor ||--o{ ClinicDoctor : atua_em
    Clinic ||--o{ Specialty : cataloga
    Clinic ||--o{ Procedure : oferece
    Clinic ||--o{ Patient : cadastra
    Clinic ||--o{ Appointment : agenda
    Doctor ||--o{ Appointment : atende
    Procedure ||--o{ Appointment : realiza
    Patient ||--o{ Appointment : comparece
    Appointment ||--o| MedicalRecord : gera
    MedicalRecord ||--o{ MedicalRecordVersion : versiona
    Appointment ||--o{ Prescription : origina
    Prescription ||--o| Prescription : retifica_supersedes
    Clinic ||--o{ FinancialEntry : movimenta
    Clinic ||--o{ AuditLog : audita
```

### Restrições Estruturais Garantidas no Banco
- **RN-21:** `@@unique([crm, crmUf])` em `doctors` garante unicidade global do par CRM + UF.
- **RN-22:** `@@unique([clinicId, doctorId])` em `clinic_doctors` permite vínculo N:N entre médicos e clínicas, com horário e duração individuais por unidade (`RN-45`).
- **RN-31:** `@@unique([clinicId, cpfHash])` em `patients` impede duplicidade de CPF na mesma clínica preservando a criptografia em repouso.
- **RN-60 / RN-62:** `appointmentId @unique` em `medical_records` e `@@unique([medicalRecordId, versionNumber])` em `medical_record_versions` garantem histórico versionado sem sobrescrita.
- **RN-54 / RN-55:** `verificationCode @unique` e `supersedesId @unique` em `prescriptions` garantem cadeia imutável de retificações e código verificador exclusivo.

---

## 3. Fluxo de Autenticação, Multi-clínica (RN-00) e RBAC (RN-11)

```mermaid
sequenceDiagram
    participant C as Frontend (Next.js)
    participant A as Backend (FastAPI)
    participant DB as PostgreSQL (Prisma)

    C->>A: POST /api/v1/auth/login (email, senha)
    A->>DB: Busca usuário + verifica hash Argon2id
    A->>DB: Persiste hash SHA-256 do Refresh Token
    A-->>C: access_token (JWT 30m) + refresh_token (7d) + clínicas/perfis

    C->>A: GET /api/v1/patients (Bearer JWT + X-Clinic-Id)
    A->>A: Valida assinatura/expiração do JWT
    A->>DB: Verifica ClinicMembership ativo para (user_id, X-Clinic-Id)
    alt Vínculo inexistente ou inativo
        A-->>C: 403 Forbidden (Isolamento RN-00)
    else Vínculo ativo
        A->>DB: Consulta filtrada obrigatoriamente por clinic_id
        A-->>C: 200 OK (somente dados da clínica ativa)
    end
```

### Matriz de Permissões por Perfil (RN-11, RN-12, RN-13, RN-64)

| Módulo / Operação | Gestor da clínica | Médico | Secretária / Recepcionista |
|---|:---:|:---:|:---:|
| Criar/configurar clínicas e membros | Sim | Não | Não |
| Consultar logs de auditoria (`RN-01`) | Sim | Não | Não |
| Cadastrar, editar, vincular e inativar médicos | Sim | Somente leitura (e próprio horário) | Somente leitura |
| Cadastrar, editar e buscar pacientes | Sim | Sim | Sim |
| Inativar pacientes (`RN-32`) | Sim | Não | Sim |
| Operar agenda da clínica (`RN-40..46`) | Sim | Própria agenda | Sim (toda a clínica) |
| Ler prontuário eletrônico (`RN-64`) | **Bloqueado (403)** | Autor + médicos da mesma clínica | **Bloqueado (403)** |
| Criar e versionar prontuário (`RN-12`, `RN-60`, `RN-62`) | **Bloqueado (403)** | Somente médico autor da consulta `realizada` | **Bloqueado (403)** |
| Criar, assinar e retificar receita (`RN-12`, `RN-51..54`) | **Bloqueado (403)** | Somente médico autor da consulta | **Bloqueado (403)** |
| Acessar receita já assinada para entrega (`RN-53`) | Sim | Sim | Somente se assinada |

---

## 4. Fluxo da Receita Digital Assinada e Verificação Pública (RN-50 a RN-55)

```mermaid
sequenceDiagram
    participant M as Médico Autor
    participant API as FastAPI (/prescriptions)
    participant ICP as SignatureProvider (ICP-Brasil)
    participant DB as PostgreSQL
    participant P as Paciente / Farmácia

    M->>API: POST /prescriptions (appointment_id, items[])
    API->>DB: Cria receita RASCUNHO (itens cifrados AES-256-GCM) + AuditLog(CREATE)
    M->>API: POST /prescriptions/{id}/sign
    API->>API: Calcula SHA-256 canônico do conteúdo
    API->>ICP: sign(content_hash, CRM/UF, médico)
    ICP-->>API: SignatureResult (certificado + envelope assinado)
    API->>ICP: verify(content_hash, signature_payload)
    API->>DB: Status ASSINADA + verification_code + AuditLog(SIGN)
    API-->>M: Receita assinada + QR Code + URL /verificar-receita/{codigo}

    P->>API: GET /public/prescriptions/verify/{codigo}
    API->>DB: Carrega receita + AuditLog(VERIFY)
    API->>API: Recalcula SHA-256 e valida assinatura via ICP
    API-->>P: Autenticidade, dados do médico, itens e status (Ativa ou Substituída)
```

---

## 5. Segurança e LGPD (Art. 11 — RN-01, RN-02, RN-03)

1. **Criptografia em trânsito:** Aplicação preparada para terminação TLS/HTTPS (proxy reverso em produção), CORS restrito a `BACKEND_CORS_ORIGINS` e cabeçalhos defensivos (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Cache-Control: no-store`).
2. **Criptografia em repouso (AES-256-GCM):** Implementada em `backend/app/core/crypto.py` com nonce aleatório de 96 bits por valor cifrado (`v1:<base64>`), protegendo:
   - CPF dos pacientes (`patients.cpf_encrypted`)
   - Conteúdo clínico de todas as versões de prontuário (`medical_record_versions.content_encrypted`)
   - Itens prescritos das receitas (`prescriptions.items_encrypted`)
3. **Índice Cego (Blind Index):** `HMAC-SHA256(BLIND_INDEX_KEY, "{clinic_id}:{cpf}")` permite detectar duplicidade exata por CPF na clínica (`RN-31`) sem armazenar o CPF em texto puro no banco.
4. **Senhas e Tokens:** Senhas com **Argon2id** (`argon2-cffi`); refresh tokens armazenados somente como hash SHA-256 com **rotação obrigatória** a cada uso e revogação no logout.
5. **Auditoria obrigatória (`RN-01`):** Toda leitura (`READ`, `VERIFY`) e mutação (`CREATE`, `UPDATE`, `SIGN`, `SUPERSEDE`, `DEACTIVATE`) em prontuário e receita é gravada em `audit_logs` com usuário, ação, timestamp, entidade e metadados sem vazar conteúdo sensível.
6. **Imutabilidade e inativação (`RN-03`, `RN-23`, `RN-32`, `RN-42`, `RN-63`):** Nenhuma entidade clínica é excluída fisicamente; todas usam `is_active = false` + `deactivated_at`, cancelamento com motivo preservado ou versionamento/substituição.

---

## 6. Camadas de Integração Isoladas

### 6.1 Assinatura ICP-Brasil em Nuvem (`backend/app/services/signature/`)
- **Contrato:** `SignatureProvider` (`base.py`) com métodos `sign(SignatureRequest) -> SignatureResult` e `verify(content_hash, signature_payload) -> bool`.
- **Implementação atual:** `MockICPBrasilProvider` (`mock_icp.py`), selecionada por `SIGNATURE_PROVIDER=mock_icp_brasil`.
- **Como trocar o fornecedor (ex.: Vidaas, BirdID, SafeID, Soluti):**
  1. Criar um novo módulo em `backend/app/services/signature/<provedor>.py` herdando de `SignatureProvider`.
  2. Registrar a opção em `backend/app/services/signature/factory.py`.
  3. Definir `SIGNATURE_PROVIDER=<provedor>` no `.env`. Nenhuma rota, schema ou tela precisa ser modificada.

### 6.2 Lembretes de Consulta (`backend/app/services/reminder/`)
- **Contrato:** `ReminderProvider` (`base.py`) com `send_reminder(ReminderRequest) -> ReminderResult`.
- **Implementação atual:** `MockReminderProvider` (`mock_provider.py`), selecionada por `REMINDER_PROVIDER=mock_reminder`.
- **Como plugar WhatsApp Business API / SMTP / SMS:** criar novo adaptador herdando de `ReminderProvider` e registrá-lo em `factory.py`.

---

## 7. Catálogo de Endpoints REST (`/api/v1`)

| Domínio | Método | Endpoint | Perfis permitidos | Regras atendidas |
|---|---|---|---|---|
| Saúde | `GET` | `/health` | Público | Healthcheck |
| Auth | `POST` | `/api/v1/auth/register` | Público | Cria conta, clínica inicial e Gestor |
| Auth | `POST` | `/api/v1/auth/login` | Público | JWT + Refresh Token |
| Auth | `POST` | `/api/v1/auth/refresh` | Público (refresh token) | Rotação de Refresh Token |
| Auth | `POST` | `/api/v1/auth/logout` | Público (refresh token) | Revogação de sessão |
| Auth | `GET` | `/api/v1/auth/me` | Autenticado | Perfil e clínicas vinculadas |
| Clínicas | `GET` | `/api/v1/clinics` | Autenticado | Lista clínicas ativas do usuário (`RN-10`) |
| Clínicas | `POST` | `/api/v1/clinics` | `GESTOR` | Cria nova unidade na conta (`RN-10`) |
| Clínicas | `GET` / `PATCH` | `/api/v1/clinics/current` | Todos / `GESTOR` | Configurações e lembretes (`RN-46`) |
| Clínicas | `POST` | `/api/v1/clinics/current/deactivate` | `GESTOR` | Inativa clínica (`RN-03`) |
| Equipe | `GET` / `POST` / `PATCH` | `/api/v1/clinics/current/members[/{id}]` | `GESTOR` | Gestão de perfis (`RN-11`) |
| Auditoria | `GET` | `/api/v1/audit-logs` | `GESTOR` | Consulta logs da clínica (`RN-01`) |
| Médicos | `GET` | `/api/v1/doctors` | Todos | Lista médicos da clínica |
| Médicos | `GET` | `/api/v1/doctors/account` | `GESTOR` | Lista médicos da conta (`RN-22`) |
| Médicos | `POST` | `/api/v1/doctors` | `GESTOR` | Cadastro com CRM+UF único (`RN-20`, `RN-21`) |
| Médicos | `POST` | `/api/v1/doctors/{id}/link` | `GESTOR` | Vínculo multi-clínica (`RN-22`) |
| Médicos | `PATCH` | `/api/v1/doctors/{id}` | `GESTOR` | Edição de dados e horários |
| Médicos | `PATCH` | `/api/v1/doctors/{id}/schedule` | `GESTOR`, `MEDICO` (próprio) | Horário e duração padrão (`RN-45`) |
| Médicos | `POST` / `DELETE` | `/api/v1/doctors/{id}[/deactivate]` | `GESTOR` | Inativação segura (`RN-23`) |
| Pacientes | `GET` | `/api/v1/patients/check-duplicate` | Todos | Checagem prévia de CPF (`RN-31`) |
| Pacientes | `GET` / `POST` | `/api/v1/patients` | Todos | Listagem/busca e cadastro sem duplicar (`RN-30`, `RN-31`) |
| Pacientes | `GET` / `PATCH` | `/api/v1/patients/{id}` | Todos | Detalhe e atualização |
| Pacientes | `POST` / `DELETE` | `/api/v1/patients/{id}[/deactivate]` | `GESTOR`, `SECRETARIA` | Inativação segura (`RN-32`) |
| Agenda | `GET` | `/api/v1/appointments` | Todos | Visão dia/semana filtrável (`RN-44`) |
| Agenda | `POST` | `/api/v1/appointments` | Todos (`MEDICO` própria) | Bloqueia sobreposição e fora de janela (`RN-40`, `RN-45`) |
| Agenda | `PATCH` | `/api/v1/appointments/{id}/reschedule` | Todos (`MEDICO` própria) | Reagendamento validado (`RN-40`) |
| Agenda | `PATCH` | `/api/v1/appointments/{id}/status` | Todos (`MEDICO` própria) | Transições e validação de `FALTOU` (`RN-41`, `RN-43`) |
| Agenda | `POST` | `/api/v1/appointments/{id}/confirm` | Todos (`MEDICO` própria) | Confirmação manual (`RN-46`) |
| Agenda | `POST` | `/api/v1/appointments/{id}/cancel` | Todos (`MEDICO` própria) | Cancelamento com motivo preservado (`RN-42`) |
| Agenda | `POST` | `/api/v1/appointments/{id}/send-reminder` | Todos | Disparo de lembrete via adaptador (`RN-46`) |
| Prontuário | `POST` | `/api/v1/medical-records` | `MEDICO` (autor) | Vinculado a consulta `REALIZADA` (`RN-12`, `RN-60`) |
| Prontuário | `PUT` | `/api/v1/medical-records/{id}` | `MEDICO` (autor) | Edição versionada imutável (`RN-62`, `RN-63`) |
| Prontuário | `GET` | `/api/v1/medical-records/{id}` | `MEDICO` (mesma clínica) | Leitura auditada (`RN-01`, `RN-64`) |
| Prontuário | `GET` | `/api/v1/medical-records/patient/{id}/timeline` | `MEDICO` (mesma clínica) | Histórico cronológico (`RN-61`, `RN-64`) |
| Receitas | `GET` / `GET /{id}` | `/api/v1/prescriptions[/{id}]` | Todos (`SECRETARIA` só assinadas) | Listagem e leitura auditada (`RN-01`, `RN-53`) |
| Receitas | `POST` / `PUT /{id}` | `/api/v1/prescriptions[/{id}]` | `MEDICO` (autor) | Rascunho imutável após assinar (`RN-50`, `RN-51`, `RN-54`) |
| Receitas | `POST` | `/api/v1/prescriptions/{id}/sign` | `MEDICO` (autor) | Assinatura ICP-Brasil (`RN-52`) |
| Receitas | `POST` | `/api/v1/prescriptions/{id}/correct` | `MEDICO` (autor) | Nova receita vinculada (`RN-54`) |
| Receitas | `GET` | `/api/v1/prescriptions/{id}/patient-document` | Todos | Entrega bloqueada sem assinatura (`RN-53`) |
| Público | `GET` | `/api/v1/public/prescriptions/verify/{code}` | Público | Validação de autenticidade e QR (`RN-55`) |
| Especialidades | `GET` / `POST` / `PATCH` / `DELETE` | `/api/v1/specialties[/{id}]` | Todos / `GESTOR` | Catálogo de especialidades por clínica (`RN-00`, `RN-03`) |
| Procedimentos | `GET` / `POST` / `PATCH` / `DELETE` | `/api/v1/procedures[/{id}]` | Todos / `GESTOR` | Exames e procedimentos agendáveis na mesma agenda (`RN-00`, `RN-03`) |
| Financeiro | `GET` | `/api/v1/financial/summary` | `GESTOR`, `SECRETARIA` | Resumo de caixa e pendências em BRL |
| Financeiro | `GET` / `POST` / `PATCH` | `/api/v1/financial/entries[/{id}]` | `GESTOR` (todos), `SECRETARIA` (`RECEBER`) | Contas a Receber e Contas a Pagar (`RN-00`, `RN-01`) |
| Financeiro | `POST` | `/api/v1/financial/entries/{id}/settle` | `GESTOR`, `SECRETARIA` (`RECEBER`) | Baixa (recebimento ou pagamento) |
| Financeiro | `POST` | `/api/v1/financial/entries/{id}/cancel` | `GESTOR`, `SECRETARIA` (`RECEBER`) | Cancelamento com motivo sem exclusão física (`RN-03`) |

---

## 8. Fora de Escopo do MVP (Não Implementado Intencionalmente)

- Telemedicina por vídeo.
- Faturamento TISS e integração com operadoras.
- Prontuário com anexos de arquivos ou modelos por especialidade.
