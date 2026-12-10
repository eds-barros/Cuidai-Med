# Links, Acessos e Guia Operacional — CuidaíMed

Este documento centraliza todos os **links do repositório**, **URLs locais e portas**, **credenciais de demonstração**, **variáveis de ambiente** e **comandos de execução e testes**.

---

## 1. Links do Repositório e Documentação

- **Repositório GitHub:** https://github.com/eds-barros/Cuidai-Med.git
- **Visão Geral (README):** [README.md](../README.md)
- **Documentação de Arquitetura e API:** [docs/ARQUITETURA.md](./ARQUITETURA.md)
- **Documento de Segurança e Conformidade LGPD:** [docs/SEGURANCA.md](./SEGURANCA.md)
- **Premissas `[SUPOR]` e Perguntas em Aberto:** [docs/PREMISSAS_SUPOR.md](./PREMISSAS_SUPOR.md)
- **Schema Prisma (PostgreSQL):** [backend/prisma/schema.prisma](../backend/prisma/schema.prisma)
- **Orquestração Docker:** [docker-compose.yml](../docker-compose.yml)

---

## 2. URLs e Portas do Ambiente Local

Ao executar `docker compose up --build`, os serviços ficam disponíveis nos endereços abaixo:

| Serviço / Tela | URL | Acesso | Descrição |
|---|---|---|---|
| **Frontend Web (Início)** | http://localhost:3007 | Redireciona | Encaminha para `/dashboard` (autenticado) ou `/login` |
| **Dashboard Gerencial e Clínico** | http://localhost:3007/dashboard | Todos os perfis (RBAC) | KPIs da agenda e faltas, gráfico diário, próximos atendimentos, alertas, financeiro (`GESTOR`/`SECRETARIA`), painel PEP (`MEDICO`) e auditoria (`GESTOR`) |
| **Login e Criação de Clínica** | http://localhost:3007/login | Público | Autenticação JWT e cadastro de nova conta/clínica |
| **Agenda de Consultas** | http://localhost:3007/agenda | Todos os perfis | Visão Dia/Semana, filtro por médico/clínica, confirmação manual e lembretes |
| **Cadastro de Médicos** | http://localhost:3007/medicos | Todos (`GESTOR` edita) | CRM/UF único, vínculo multi-clínica, filtro por especialidade e horários |
| **Cadastro de Especialidades** | http://localhost:3007/especialidades | Todos (`GESTOR` edita) | Catálogo de especialidades da clínica (16 pré-cadastradas + novas) |
| **Procedimentos e Exames** | http://localhost:3007/procedimentos | Todos (`GESTOR` edita) | Catálogo de exames (sangue, raio-x, tomografia etc.) agendáveis na agenda |
| **Área Financeira** | http://localhost:3007/financeiro | `GESTOR` e `SECRETARIA` (a receber) | Contas a Receber (consultas, exames, planos) e Contas a Pagar (materiais, patrimônio, despesas) em BRL |
| **Cadastro de Pacientes** | http://localhost:3007/pacientes | Todos os perfis | Busca, checagem de duplicidade por CPF e inativação |
| **Prontuário Eletrônico (PEP)** | http://localhost:3007/prontuario e `/pacientes/{id}` | Somente `MEDICO` | Resumo de problemas/alergias/intervenções, anamnese, exame objetivo, sinais vitais, prescrições, atestados, exames e encaminhamentos |
| **Receitas Digitais** | http://localhost:3007/receitas | Todos (`MEDICO` emite/assina) | Rascunho, assinatura ICP-Brasil, QR Code e retificação |
| **Clínica, Equipe e Auditoria** | http://localhost:3007/clinica | Somente `GESTOR` | Multi-clínica, usuários/perfis, config de lembretes e logs de auditoria |
| **Verificação Pública de Receita** | http://localhost:3007/verificar-receita/{codigo} | **Público (sem login)** | Validação de autenticidade ICP-Brasil via link ou QR Code (`RN-55`) |
| **API REST Base** | http://localhost:8007/api/v1 | JWT + `X-Clinic-Id` | Endpoints REST do backend FastAPI |
| **Swagger UI (OpenAPI)** | http://localhost:8007/docs | Público (dev) | Documentação interativa e testes diretos da API |
| **ReDoc** | http://localhost:8007/redoc | Público (dev) | Referência visual da especificação OpenAPI |
| **Healthcheck API** | http://localhost:8007/health | Público | Verifica disponibilidade do backend |
| **PostgreSQL 16** | `localhost:5432` | Interno / Local | Banco `cuidaimed`, usuário `cuidaimed` |

---

## 3. Credenciais de Demonstração (Seed Automático)

O script idempotente [`backend/app/seed.py`](../backend/app/seed.py) é executado automaticamente na subida do contêiner `backend` (`RUN_SEED=true`) e cria duas clínicas, quatro usuários, dois médicos (sendo um multi-clínica), dois pacientes, consultas, um prontuário e uma receita digital já assinada.

> **Senha padrão de todos os usuários de demonstração:** `CuidaMed@2026`

| Perfil | Nome | E-mail de Acesso | Clínicas Vinculadas | O que testar com este perfil |
|---|---|---|---|---|
| **Gestor da clínica** | Fernanda Almeida | `gestor@cuidaimed.com.br` | Jardins (SP) e Cambuí (Campinas) | Troca de clínica, cadastro/vínculo de médicos, equipe, lembretes, auditoria (`RN-01`); bloqueado no prontuário (`RN-64`) |
| **Médico** | Dr. Ricardo Mendes (CRM 148920/SP) | `ricardo.mendes@cuidaimed.com.br` | Jardins (SP) e Cambuí (Campinas) | Troca de clínica, prontuário versionado da própria consulta (`RN-60..63`), emissão/assinatura/retificação de receita (`RN-50..55`) |
| **Médica** | Dra. Camila Nogueira (CRM 173412/SP) | `camila.nogueira@cuidaimed.com.br` | Jardins (SP) | Leitura de prontuário de paciente da mesma clínica (`RN-64`), bloqueio de edição no prontuário de outro médico (`RN-62`) |
| **Secretária** | Juliana Costa | `secretaria@cuidaimed.com.br` | Jardins (SP) | Agendamento, confirmação manual, envio de lembrete, cancelamento com motivo, cadastro de pacientes; bloqueada no prontuário (`RN-13`) |

### Credenciais do PostgreSQL Local (Docker)
- **Host:** `localhost` (ou `postgres` na rede Docker)
- **Porta:** `5432`
- **Database:** `cuidaimed`
- **Usuário:** `cuidaimed`
- **Senha:** `cuidaimed_dev_password`

---

## 4. Variáveis de Ambiente (`.env.example`)

Copie `.env.example` para `.env` na raiz antes de iniciar. Em produção, **substitua obrigatoriamente** todas as chaves secretas:

| Variável | Finalidade | Padrão Local |
|---|---|---|
| `DATABASE_URL` | String de conexão PostgreSQL do Prisma | `postgresql://cuidaimed:cuidaimed_dev_password@postgres:5432/cuidaimed?schema=public` |
| `JWT_SECRET_KEY` | Chave de assinatura dos tokens JWT | Chave dev (>= 32 chars; **trocar em produção**) |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Validade do access token JWT | `30` |
| `REFRESH_TOKEN_EXPIRE_DAYS` | Validade do refresh token | `7` |
| `DATA_ENCRYPTION_KEY` | Chave AES-256-GCM (32 bytes base64 urlsafe) para dados sensíveis LGPD (`RN-02`) | Chave dev (**gerar aleatória em produção**) |
| `BLIND_INDEX_KEY` | Segredo HMAC-SHA256 para busca de duplicidade de CPF (`RN-31`) | Chave dev (**trocar em produção**) |
| `SIGNATURE_PROVIDER` | Adaptador de assinatura ICP-Brasil em nuvem (`RN-52`) | `mock_icp_brasil` |
| `REMINDER_PROVIDER` | Adaptador de lembretes (`RN-46`) | `mock_reminder` |
| `BACKEND_CORS_ORIGINS` | Origens liberadas no CORS (separadas por vírgula) | `http://localhost:3007` |
| `NEXT_PUBLIC_API_URL` | URL base da API consumida pelo navegador | `http://localhost:8007/api/v1` |
| `NEXT_PUBLIC_APP_URL` | URL pública do frontend usada para gerar links/QR de receitas (`RN-55`) | `http://localhost:3007` |
| `DEV_INMEMORY_DB` | Modo opcional de preview local em memória com seed automático (quando Docker/PostgreSQL não estiverem instalados; **nunca usar em produção**) | `false` |

---

## 5. Comandos Rápidos

### Subir tudo com Docker Compose (Recomendado — PostgreSQL 16 + Prisma)
```bash
cp .env.example .env
docker compose up --build
```

### Preview local rápido sem Docker/PostgreSQL (`DEV_INMEMORY_DB=true`)
```powershell
# Terminal 1 — Backend (:8007) com seed automático em memória
cd backend
$env:DEV_INMEMORY_DB="true"
.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8007

# Terminal 2 — Frontend (:3007)
cd frontend
npm run dev
```

### Encerrar e limpar volumes locais (se desejar resetar o banco)
```bash
docker compose down -v
```

### Rodar testes do Backend (Python / Pytest / Prisma)
```bash
cd backend
python -m venv .venv
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
# Linux / macOS:      source .venv/bin/activate
pip install -r requirements.txt
prisma validate --schema=./prisma/schema.prisma
pytest -v
```

### Rodar verificação e testes do Frontend (Next.js / TypeScript / Vitest)
```bash
cd frontend
npm install
npm run typecheck
npm test
npm run build
```
