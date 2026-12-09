# Registro de Premissas `[SUPOR]` e Perguntas em Aberto

Este documento consolida todas as premissas marcadas como `[SUPOR]` na especificação do **CuidaíMed**, confirmadas com o usuário antes da implementação, bem como pontos em aberto para evolução pós-MVP.

---

## Módulo 1: Clínicas, Perfis e Auditoria (RN-00 a RN-13)

### Premissas `[SUPOR]` adotadas
- **RN-03 (Inativação sem exclusão física):** Nenhuma entidade clínica ou operacional (clínica, vínculo de membro, médico, paciente, consulta, prontuário ou receita) sofre exclusão física (`DELETE` no banco). Todas utilizam inativação lógica (`is_active = false`, `deactivated_at`) ou versionamento/status (`CANCELADA`, `SUBSTITUIDA`).
- **RN-11 e RN-13 (Matriz detalhada de permissões por perfil):**
  | Recurso / Ação | Gestor da clínica | Médico | Secretária / Recepcionista |
  |---|---|---|---|
  | Gerenciar clínicas da conta e membros | Sim | Não | Não |
  | Visualizar logs de auditoria da clínica | Sim | Não | Não |
  | Cadastrar / editar / inativar médicos | Sim | Somente leitura | Somente leitura |
  | Configurar horários e duração de consulta | Sim | Próprio vínculo | Somente leitura |
  | Cadastrar / editar / inativar pacientes | Sim | Leitura / Cadastro | Sim |
  | Operar agenda (agendar, reagendar, confirmar, cancelar, falta) | Sim | Própria agenda | Sim (toda a clínica) |
  | Ler prontuário eletrônico | **Não** | Próprio + outros médicos da mesma clínica | **Não** |
  | Criar / versionar prontuário eletrônico | **Não** | Somente médico autor da consulta `realizada` | **Não** |
  | Emitir / assinar / retificar receita digital | **Não** | Somente médico autor da consulta | **Não** |
  | Visualizar status/link de receita já assinada | Sim (metadados) | Sim | Somente status/entrega se assinada |

### Perguntas em aberto (Módulo 1)
1. Em um cenário futuro, um mesmo usuário poderá ter mais de um perfil na mesma clínica (ex.: Médico que também é Gestor da própria clínica)? No MVP, cada vínculo `ClinicMembership` possui um perfil principal; pode evoluir para lista de papéis ou permissão composta.

---

## Módulo 2: Cadastro de Médicos (RN-20 a RN-23)

### Premissas `[SUPOR]` adotadas
- **RN-20 (Lista completa de campos):** `nome`, `CRM`, `UF do CRM`, `especialidade` (obrigatórios), além de `e-mail` (obrigatório para vínculo de acesso) e `telefone` (opcional), mais `is_active` / `deactivated_at`.
- **RN-22 (Médico em múltiplas clínicas):** Modelado via entidade de vínculo N:N `ClinicDoctor` (`clinic_id`, `doctor_id`). O médico mantém registro único por `(CRM, UF)` (RN-21) na conta/sistema e pode ser vinculado a múltiplas clínicas, com agenda e horários independentes por clínica.

### Perguntas em aberto (Módulo 2)
1. Um médico já cadastrado em outra conta (outro tenant) poderá ser vinculado por convite usando o mesmo `(CRM, UF)`? No MVP, o vínculo multi-clínica funciona entre clínicas da mesma conta, mantendo a unicidade global de `(CRM, UF)`.

---

## Módulo 3: Cadastro de Pacientes (RN-30 a RN-32)

### Premissas `[SUPOR]` adotadas
- **RN-30 (Documento e campos):** Documento principal definido como **CPF** (validado pelos dígitos verificadores). Campos: `nome`, `CPF`, `data de nascimento` (opcional), `telefone` (obrigatório como contato), `e-mail` (opcional), `is_active` / `deactivated_at`.
- **RN-31 (Critério de duplicidade):** Comparação exata pelo **CPF normalizado (11 dígitos)** dentro da mesma clínica (`clinic_id`), usando índice determinístico HMAC-SHA256 (para preservar criptografia em repouso — RN-02). A checagem inclui pacientes inativos; havendo correspondência, o cadastro é bloqueado (`HTTP 409`) e os dados do paciente existente são retornados para exibição.

### Perguntas em aberto (Módulo 3)
1. Haverá necessidade futura de cadastrar recém-nascidos ou estrangeiros sem CPF (ex.: documento do responsável ou passaporte)?

---

## Módulo 4: Agenda de Consultas e Lembretes (RN-40 a RN-46)

### Premissas `[SUPOR]` adotadas
- **RN-45 (Horário de funcionamento e duração padrão por médico):** Configuráveis por vínculo `ClinicDoctor`, com padrão **segunda a sexta-feira, das 08:00 às 18:00**, e **duração padrão de 30 minutos**.
- **RN-46 (Lembretes e confirmação manual):**
  - Implementada primeiro a **confirmação manual** na consulta (`confirmed_at`, `confirmed_by`, `confirmation_note`), alterando o status para `confirmada`.
  - Camada isolada de envio de lembretes (`ReminderProvider`) com canais configuráveis por clínica (`WHATSAPP`, `EMAIL` ou `SMS`) e antecedência padrão de **24 horas** (configurável por clínica). No ambiente local, o adaptador `MockReminderProvider` simula e registra o envio sem depender de credenciais externas.

### Perguntas em aberto (Módulo 4)
1. Qual provedor real de WhatsApp Business API / E-mail / SMS será contratado para substituir o `MockReminderProvider` em produção?
2. A clínica deseja permitir encaixes fora do horário configurado do médico mediante aviso ou bloqueio rígido? (No MVP, horários fora da janela configurada são bloqueados na validação padrão, com configuração editável por médico).

---

## Módulo 5: Receita Digital Assinada (RN-50 a RN-55)

### Premissas `[SUPOR]` adotadas
- **RN-52 (Provedor ICP-Brasil em nuvem):** Interface abstrata `SignatureProvider` isolada em `backend/app/services/signature/`, com implementação `MockICPBrasilProvider` pronta para desenvolvimento local e testes, permitindo plugar BirdID, Vidaas, SafeID ou Soluti alterando apenas o adaptador e a variável `SIGNATURE_PROVIDER`.
- **RN-54 (Correção de receita assinada):** Receitas com status `ASSINADA` são estritamente imutáveis. A ação de retificação gera uma nova receita em rascunho vinculada à anterior (`supersedes_id`). Ao assinar a nova receita, a anterior passa automaticamente ao status `SUBSTITUIDA`, preservando ambas no histórico.
- **RN-55 (Verificação de autenticidade pelo paciente):** Ao assinar, o sistema gera um hash SHA-256 canônico do conteúdo, um código verificador único e um **QR Code + link público** (`/verificar-receita/{codigo}`) onde o paciente ou farmácia pode conferir a autenticidade, dados do médico (nome, CRM/UF), data da assinatura, status (ativa ou substituída) e integridade criptográfica.

### Perguntas em aberto (Módulo 5)
1. Qual provedor ICP-Brasil em nuvem (ex.: Vidaas, BirdID, SafeID) será contratado e qual o fluxo de autorização (push no app / OTP) preferido pelos médicos?
2. Quando a regulamentação sanitária aplicável (ex.: receitas controladas/SNCR) for definida (RN-04), quais campos regulatórios adicionais entrarão na versão pós-MVP?

---

## Módulo 6: Prontuário Eletrônico Mínimo (RN-60 a RN-64)

### Premissas `[SUPOR]` adotadas
- **RN-62 (Versionamento e campos mínimos):** Estrutura clínica mínima sem anexos nem modelos por especialidade (`queixa principal`, `evolução / anotações clínicas`, `hipótese diagnóstica`, `conduta`), criptografada em repouso (AES-256-GCM). Apenas o médico autor pode editar, criando nova linha imutável em `MedicalRecordVersion` com número sequencial, autor, motivo da alteração e timestamp, preservando todas as versões anteriores.
- **RN-64 (Restrição de acesso):** Leitura permitida ao **médico autor e a outros médicos ativos da mesma clínica** (continuidade do cuidado), com registro obrigatório em auditoria (RN-01). **Secretária e Gestor não têm acesso** ao conteúdo clínico.

### Perguntas em aberto (Módulo 6)
1. Em caso de desligamento definitivo do médico autor, o Conselho/Diretor Técnico da clínica precisará de algum mecanismo formal de adendo? No MVP, somente o autor edita, conforme RN-62.
