# CuidaíMed

SaaS web responsivo (desktop, tablet e celular) em **português do Brasil (`pt-BR`)** para gestão de médicos e clínicas, focado em resolver **agenda desorganizada** e **faltas de pacientes**.

- **Repositório GitHub:** https://github.com/eds-barros/Cuidai-Med.git
- **Arquitetura, Diagramas e Catálogo da API:** [docs/ARQUITETURA.md](docs/ARQUITETURA.md)
- **Segurança, LGPD e Relatório de Auditoria:** [docs/SEGURANCA.md](docs/SEGURANCA.md)
- **Links, URLs, Portas e Credenciais de Acesso:** [docs/LINKS_E_ACESSOS.md](docs/LINKS_E_ACESSOS.md)
- **Premissas `[SUPOR]` e Perguntas em Aberto:** [docs/PREMISSAS_SUPOR.md](docs/PREMISSAS_SUPOR.md)

---

## Escopo Entregue

1. **Multi-clínica, perfis e auditoria (`RN-00` a `RN-13`):** isolamento rigoroso por clínica (`X-Clinic-Id`), perfis `Gestor da clínica`, `Médico` e `Secretária / Recepcionista`, criptografia AES-256-GCM em repouso (LGPD art. 11), inativação sem exclusão física e trilha de auditoria.
2. **Cadastro de médicos, especialidades e pacientes (`RN-20` a `RN-32`):** unicidade global de `CRM + UF`, vínculo multi-clínica de médicos, catálogo de especialidades por clínica (16 pré-cadastradas + cadastro de novas) com filtro/agrupamento por especialidade, validação de CPF brasileiro e bloqueio de duplicidade de paciente por CPF na clínica.
3. **Procedimentos/Exames e Agenda Unificada (`RN-40` a `RN-46`):** cadastro de exames e procedimentos (exame de sangue, raio-x, tomografia, ultrassonografia, ECG etc. com duração padrão e preparo), **calendário visual mensal** sincronizado com a lista por dia/semana, agendamento unificado de consultas e exames na mesma agenda, bloqueio de sobreposição, 5 status (`agendada`, `confirmada`, `realizada`, `faltou`, `cancelada` com motivo), confirmação manual e camada isolada de envio de lembretes.
4. **Prontuário eletrônico mínimo (`RN-60` a `RN-64`):** vinculado à consulta `realizada`, histórico cronológico do paciente, edição versionada exclusivamente pelo médico autor preservando versões anteriores, restrito a médicos da clínica e auditado.
5. **Receita digital assinada (`RN-50` a `RN-55`):** vinculada à consulta pelo médico autor, camada isolada de assinatura ICP-Brasil em nuvem, bloqueio de entrega sem assinatura válida, imutabilidade após assinatura com fluxo de retificação vinculada e página pública de verificação com QR Code (`/verificar-receita/{codigo}`).
6. **Área Financeira em BRL (`R$`):** **Contas a Receber** (consultas/exames particulares, repasses de planos de saúde e outros recebimentos, com vínculo opcional à agenda/paciente) e **Contas a Pagar** (materiais de expediente, insumos para procedimentos, patrimônio/equipamentos e despesas), resumo de caixa realizado/previsto, baixa com forma de pagamento e cancelamento auditado sem exclusão física (`RN-03`).

> **Fora do MVP (não implementado):** telemedicina por vídeo, faturamento TISS / integração com operadoras, prontuário com anexos ou modelos por especialidade.

---

## Stack Obrigatória

- **Frontend:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS
- **Backend:** Python 3.12, FastAPI (REST), Pydantic v2
- **Banco de Dados:** PostgreSQL 16
- **ORM:** Prisma (`prisma-client-py` + migrações em `backend/prisma/migrations`)
- **Autenticação:** JWT (access token) + Refresh Token com rotação e revogação, senhas com Argon2id e RBAC por clínica
- **Ambiente local:** Docker & Docker Compose

---

## Execução Local com Docker

```bash
cp .env.example .env
docker compose up --build
```

### Acessos Rápidos
- **Aplicação Web:** http://localhost:3007
- **Documentação Swagger da API:** http://localhost:8007/docs
- **Healthcheck da API:** http://localhost:8007/health
- **Verificação Pública de Receita:** `http://localhost:3007/verificar-receita/{codigo}`

### Contas de Demonstração (Seed Automático — Senha: `CuidaMed@2026`)
- **Gestor:** `gestor@cuidaimed.com.br`
- **Médico (multi-clínica):** `ricardo.mendes@cuidaimed.com.br`
- **Médica:** `camila.nogueira@cuidaimed.com.br`
- **Secretária:** `secretaria@cuidaimed.com.br`

Detalhes completos de portas, variáveis de ambiente e permissões em [docs/LINKS_E_ACESSOS.md](docs/LINKS_E_ACESSOS.md).

---

## Testes e Validação

- **Backend (`pytest` — RN-00 a RN-64):** `cd backend && pytest -v`
- **Schema Prisma:** `cd backend && prisma validate --schema=./prisma/schema.prisma`
- **Frontend (`TypeScript` + `Vitest` + `Next.js Build`):** `cd frontend && npm run typecheck && npm test && npm run build`
