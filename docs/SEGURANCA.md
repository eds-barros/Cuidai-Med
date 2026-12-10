# Documento de Segurança e Conformidade LGPD — CuidaíMed

Este documento descreve a arquitetura de segurança, os controles de proteção de dados sensíveis de saúde (**LGPD — Lei nº 13.709/2018, art. 11**), a matriz de permissões por perfil (**RBAC**), o resultado da auditoria de segurança aplicada ao sistema, a suíte de testes automatizados de segurança e o checklist obrigatório para deploy em produção.

---

## 1. Princípios e Pilares de Segurança

1. **Isolamento Multi-clínica Estrito (`RN-00`):** toda entidade de negócio (pacientes, endereços, médicos vinculados, especialidades, procedimentos, agendamentos, prontuários, documentos clínicos, exames, encaminhamentos, receitas, lançamentos financeiros e logs de auditoria) é vinculada explicitamente a uma `clinic_id`. Todas as consultas e mutações validam o vínculo ativo do usuário autenticado via cabeçalho `X-Clinic-Id` em [`backend/app/core/security.py`](../backend/app/core/security.py).
2. **Proteção de Dados Sensíveis de Saúde (`RN-02` / LGPD Art. 11):**
   - **Em repouso:** criptografia autenticada **AES-256-GCM** com nonce aleatório de 96 bits (`os.urandom(12)`) em [`backend/app/core/crypto.py`](../backend/app/core/crypto.py), aplicada sobre CPF, conteúdos do prontuário eletrônico (anamnese, exame objetivo, sinais vitais), resumo clínico longitudinal, atestados/laudos, solicitações de exames, encaminhamentos e itens de receitas digitais.
   - **Detecção de duplicidade sem expor CPF (`RN-31`):** índice cego (*blind index*) por clínica utilizando **HMAC-SHA256** (`clinic_id:cpf_normalizado`), impedindo que um CPF criptografado seja correlacionado entre clínicas distintas.
   - **Em trânsito:** TLS/HTTPS obrigatório em produção com `Strict-Transport-Security` (`HSTS`).
3. **Preservação de Histórico Clínico e Financeiro (`RN-03`, `RN-23`, `RN-32`, `RN-42`, `RN-63`):** exclusão física bloqueada para médicos, pacientes, consultas, prontuários, receitas, documentos clínicos e títulos financeiros (uso de inativação, cancelamento com motivo ou versionamento imutável).
4. **Rastreabilidade Total (`RN-01`):** toda leitura, criação, edição, assinatura, inativação e verificação pública de prontuários, receitas e operações críticas registra trilha de auditoria (`AuditLog`) com usuário, ação, entidade, metadados e timestamp UTC em [`backend/app/core/audit.py`](../backend/app/core/audit.py).

---

## 2. Autenticação, Senhas e Gestão de Sessão

Implementados em [`backend/app/core/security.py`](../backend/app/core/security.py) e [`backend/app/routers/auth.py`](../backend/app/routers/auth.py):

- **Hash de senhas:** **Argon2id** (`argon2-cffi` / `PasswordHasher`) com salt aleatório por senha.
- **Proteção contra enumeração por tempo (*timing side-channel*):** quando o e-mail informado no login não existe, executa-se uma verificação Argon2id fictícia para equalizar o tempo de resposta, retornando sempre mensagem genérica `"E-mail ou senha inválidos."`.
- **Tokens JWT (Access Token):**
  - Assinados com algoritmo fixado (`HS256` — tokens `alg: none` ou com chave inválida são rejeitados).
  - Curta duração padrão (`ACCESS_TOKEN_EXPIRE_MINUTES=30`), com validação estrita de `type == "access"`, `sub`, `iat`, `exp` e `jti`.
- **Refresh Tokens com Rotação e Detecção de Reuso:**
  - Gerados com 48 bytes criptograficamente seguros (`secrets.token_urlsafe(48)`) e armazenados no banco apenas como hash **SHA-256**.
  - Cada renovação (`/api/v1/auth/refresh`) revoga o token anterior e emite um novo par.
  - **Detecção de roubo/reuso:** se um refresh token já revogado for reapresentado, **todas as sessões (refresh tokens ativos) do usuário são revogadas imediatamente**, bloqueando o invasor e exigindo nova autenticação.
- **Revogação ao inativar acesso:** ao inativar um médico ([`doctors.py`](../backend/app/routers/doctors.py)) ou membro da clínica ([`clinics.py`](../backend/app/routers/clinics.py)), o vínculo `ClinicMembership` é desativado na hora e, se o usuário não possuir outros vínculos ativos, todos os seus refresh tokens são revogados imediatamente.

---

## 3. Proteção contra Força Bruta (Rate Limiting)

Implementada em [`backend/app/core/rate_limit.py`](../backend/app/core/rate_limit.py) (janela deslizante *thread-safe* por IP + endpoint, retornando `HTTP 429 Too Many Requests` com cabeçalho `Retry-After`):

| Endpoint | Limite Padrão | Finalidade |
|---|---|---|
| `POST /api/v1/auth/login` | 20 req / 60s por IP | Mitigar ataques de força bruta e *credential stuffing* |
| `POST /api/v1/auth/register` | 15 req / 60s por IP | Evitar criação automatizada em massa de contas |
| `POST /api/v1/auth/refresh` | 30 req / 60s por IP | Conter abuso de renovação de sessão |
| `GET /api/v1/public/prescriptions/verify/{code}` | 30 req / 60s por IP | Impedir enumeração de códigos verificadores de receitas (`RN-55`) |

---

## 4. Matriz de Controle de Acesso por Perfil (RBAC)

| Módulo / Operação | Gestor da Clínica | Médico | Secretária / Recepcionista |
|---|---|---|---|
| **Dashboard (`/dashboard`)** | Completo (Agenda + Financeiro total + Auditoria; sem PEP) | Agenda + Painel Clínico PEP (sem Financeiro/Auditoria) | Agenda + Contas a Receber (sem Pagar/PEP/Auditoria) |
| **Clínica, Equipe e Auditoria (`RN-01`)** | Total (bloqueado auto-rebaixamento do único Gestor) | Bloqueado (`403`) | Bloqueado (`403`) |
| **Médicos, Especialidades e Procedimentos** | Leitura + Cadastro/Edição/Inativação | Leitura + próprio horário (`RN-45`) | Somente leitura |
| **Pacientes e Endereços (`RN-30..32`)** | Leitura + Cadastro/Edição + Inativação | Leitura + Cadastro/Edição (inativação bloqueada `403`) | Leitura + Cadastro/Edição + Inativação |
| **Agenda e Lembretes (`RN-40..46`)** | Todas as consultas/exames da clínica | Somente próprias consultas (posse validada inclusive em lembretes) | Todas as consultas/exames da clínica |
| **Prontuário Eletrônico — PEP (`RN-60..64`)** | Bloqueado (`403` — LGPD/RN-64) | Leitura na clínica; criação/edição/cancelamento restritos ao médico autor | Bloqueado (`403` — LGPD/RN-13) |
| **Receitas Digitais (`RN-50..55`)** | Leitura de receitas da clínica | Criar, editar rascunho, assinar ICP-Brasil e retificar próprias consultas | Somente receitas `ASSINADA` / `SUBSTITUIDA` (`RASCUNHO` bloqueado `403`) |
| **Financeiro — Contas a Receber** | Total (títulos `QUITADO`/`CANCELADO` imutáveis) | Bloqueado (`403`) | Total em Contas a Receber |
| **Financeiro — Contas a Pagar** | Total (títulos `QUITADO`/`CANCELADO` imutáveis) | Bloqueado (`403`) | Bloqueado (`403`) |

---

## 5. Proteção de Aplicação Web, CORS e Cabeçalhos HTTP

### Backend FastAPI ([`backend/app/main.py`](../backend/app/main.py))
- **CORS restrito:** origens explícitas (`BACKEND_CORS_ORIGINS`), métodos limitados a `GET, POST, PUT, PATCH, DELETE, OPTIONS` e cabeçalhos limitados a `Authorization, Content-Type, X-Clinic-Id, Accept`.
- **Cabeçalhos de segurança aplicados em todas as respostas:**
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: camera=(), microphone=(), geolocation=()`
  - `X-Permitted-Cross-Domain-Policies: none`
  - `Cache-Control: no-store`
  - `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` (nas rotas da API)
  - `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` (em `ENVIRONMENT=production`)
- **Documentação OpenAPI:** `/docs`, `/redoc` e `/openapi.json` são **desabilitados automaticamente** quando `ENVIRONMENT=production`.
- **Guarda de inicialização em produção** ([`backend/app/core/config.py`](../backend/app/core/config.py)): a aplicação recusa iniciar em `ENVIRONMENT=production` caso detecte `DEV_INMEMORY_DB=true` ou qualquer segredo padrão de desenvolvimento (`JWT_SECRET_KEY`, `DATA_ENCRYPTION_KEY`, `BLIND_INDEX_KEY`).

### Frontend Next.js ([`frontend/next.config.ts`](../frontend/next.config.ts))
- `poweredByHeader: false` (remove `X-Powered-By: Next.js`).
- Cabeçalhos `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` e `X-DNS-Prefetch-Control: off` aplicados em todas as rotas.
- **Proteção contra XSS:** renderização 100% declarativa via React/JSX, com **zero uso** de `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function` ou URLs `javascript:`.

---

## 6. Relatório de Auditoria e Correções Aplicadas

Durante a auditoria de segurança do código-fonte e testes de penetração defensivos na API, foram identificadas e corrigidas **11 vulnerabilidades/fragilidades**:

| # | Severidade | Vulnerabilidade Identificada | Correção Aplicada | Arquivo |
|---|---|---|---|---|
| 1 | **Alta** | `SECRETARIA` conseguia listar receitas em rascunho não assinadas via `?status=RASCUNHO` (bypass `RN-53`) | Retorno `403 Forbidden` explícito quando `SECRETARIA` filtra por `RASCUNHO` | [`prescriptions.py`](../backend/app/routers/prescriptions.py) |
| 2 | **Alta** | Inativação de médico desativava `clinicdoctor`, mas mantinha `clinicmembership` ativa (acesso residual a agenda/pacientes) | Desativação simultânea de `clinicmembership` e revogação de refresh tokens quando sem vínculos ativos | [`doctors.py`](../backend/app/routers/doctors.py) |
| 3 | **Alta** | Endpoints de autenticação e verificação pública sem limite de requisições (risco de força bruta e enumeração) | Implementação de rate limiter *sliding-window* (`429` + `Retry-After`) | [`rate_limit.py`](../backend/app/core/rate_limit.py) |
| 4 | **Alta** | Reuso de refresh token rotacionado não invalidava sessões ativas do usuário | Revogação imediata de todos os refresh tokens ativos do usuário ao detectar reuso | [`auth.py`](../backend/app/routers/auth.py) |
| 5 | **Média** | `send_appointment_reminder` não validava posse da consulta para perfil `MEDICO` | Validação `_check_doctor_ownership_if_medico` antes do disparo | [`appointments.py`](../backend/app/routers/appointments.py) |
| 6 | **Média** | `MEDICO` conseguia inativar paciente enviando `is_active: false` via `PATCH /patients/{id}` | Alteração de `is_active` restrita a `GESTOR` e `SECRETARIA` (`403`) | [`patients.py`](../backend/app/routers/patients.py) |
| 7 | **Média** | Qualquer médico da clínica podia cancelar solicitação de exame ou encaminhamento de outro colega | Cancelamento (`CANCELADO`) restrito ao médico autor (`authorDoctorId`) | [`medical_records.py`](../backend/app/routers/medical_records.py) |
| 8 | **Média** | Títulos financeiros já quitados (`QUITADO`) aceitavam alteração de valor/categoria via `PATCH` | Bloqueio com `422` para edição de títulos `QUITADO` (`RN-03`) | [`financial.py`](../backend/app/routers/financial.py) |
| 9 | **Média** | Gestor único conseguia se auto-rebaixar causando lockout da clínica; inativação de membro não revogava refresh tokens | Bloqueio de auto-rebaixamento do único Gestor ativo + revogação de refresh tokens | [`clinics.py`](../backend/app/routers/clinics.py) |
| 10 | **Média** | Diferença de latência no login quando o e-mail não existia (enumeração de contas) | Verificação Argon2id dummy para equalização de tempo | [`auth.py`](../backend/app/routers/auth.py) |
| 11 | **Média** | CORS com wildcards (`*`), ausência de CSP/Permissions-Policy/HSTS, ausência de headers no Next.js e falta de guarda de segredos em produção | Hardening de CORS, headers HTTP completos no backend e frontend, desativação de docs e validação de segredos em produção | [`main.py`](../backend/app/main.py), [`config.py`](../backend/app/core/config.py), [`next.config.ts`](../frontend/next.config.ts) |

---

## 7. Testes Automatizados de Segurança

A suíte dedicada em [`backend/tests/test_security_audit.py`](../backend/tests/test_security_audit.py) executa verificações contínuas junto aos demais testes do projeto:

- `test_security_headers_and_production_guard` — valida headers HTTP e bloqueio de inicialização insegura em produção.
- `test_jwt_tampering_and_crypto_integrity` — valida rejeição de JWT `alg=none`, assinatura forjada e adulteração de ciphertext AES-256-GCM.
- `test_refresh_token_reuse_detection_revokes_all_sessions` — valida rotação de refresh token e revogação global em caso de reuso.
- `test_login_rate_limiting_blocks_brute_force` — valida resposta `429 Too Many Requests` + `Retry-After` após exceder tentativas.
- `test_rbac_idor_ownership_and_revocation_hardening` — valida bloqueio de `RN-53` (`?status=RASCUNHO`), revogação imediata ao inativar médico, posse de lembretes, bloqueio de inativação de paciente por médico, cancelamento exclusivo pelo autor em exames/encaminhamentos, imutabilidade de títulos financeiros quitados, proteção do último Gestor, IDOR cross-tenant e bloqueio de injeção de FK entre clínicas.

**Como executar:**
```bash
cd backend
pytest -v
```

---

## 8. Checklist Obrigatório para Produção

Antes de publicar o CuidaíMed em produção, verifique todos os itens abaixo:

- [ ] Definir `ENVIRONMENT=production` e `DEV_INMEMORY_DB=false`.
- [ ] Gerar chaves criptográficas fortes e exclusivas (`JWT_SECRET_KEY`, `DATA_ENCRYPTION_KEY` com 32 bytes base64 urlsafe e `BLIND_INDEX_KEY`) e armazená-las em cofre de segredos (Secret Manager / KMS).
- [ ] Configurar `DATABASE_URL` apontando para PostgreSQL com TLS (`sslmode=require`) e backups criptografados automáticos.
- [ ] Restringir `BACKEND_CORS_ORIGINS` exclusivamente aos domínios HTTPS oficiais do frontend.
- [ ] Executar atrás de proxy reverso com HTTPS/TLS 1.2+ (Nginx, Cloudflare, ALB ou Caddy) e configurar rate limiting distribuído (Redis) caso escale para múltiplas réplicas de backend.
- [ ] Substituir `SIGNATURE_PROVIDER=mock_icp_brasil` pelo provedor ICP-Brasil homologado (BirdID, Vidaas, SafeID, Soluti etc.) e `REMINDER_PROVIDER=mock_reminder` pelo provedor oficial de WhatsApp/SMS/E-mail.
- [ ] Revisar periodicamente os logs de auditoria (`GET /api/v1/audit-logs`) e manter dependências Python/Node atualizadas.
