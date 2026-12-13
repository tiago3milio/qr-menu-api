# QR Menu API

Backend RESTful e servidor WebSocket da plataforma SaaS **QR Menu** — um sistema multi-tenant de ementas digitais, pedidos na mesa e gestão de cozinha (KDS) em tempo real para estabelecimentos de restauração.

O cliente público e os painéis de gestão vivem no repositório [`qr-menu-web`](https://github.com/tiagoemiliodsantos/qr-menu-web).

## Funcionalidades Principais

- **Arquitetura Multi-Tenant & RBAC:** Isolamento de dados por estabelecimento com controlo de acessos baseado em funções (`SUPER_ADMIN`, `ADMIN` *Gestor*, `KITCHEN` *Cozinha*).
- **Autenticação & Segurança:**
  - Registo de gestores e criação de estabelecimentos com slug único (`/m/:slug`).
  - Início de sessão por JWT, gestão de perfil (`GET/PATCH /api/me`) e alteração de palavra-passe (`PATCH /api/me/password`).
  - Recuperação de palavra-passe através de código OTP temporário de 6 dígitos enviado por e-mail.
  - Sistema de convites por e-mail para membros da equipa (*Gestor* e *Cozinha*).
  - Exportação e eliminação de conta (`/api/account/export`, `DELETE /api/account`).
- **Gestão de Ementa & Stock:**
  - CRUD completo de categorias (com suporte a horários de disponibilidade) e pratos.
  - Controlo de stock em tempo real e marcação rápida de itens/categorias esgotados a partir da cozinha.
  - Suporte a restrições alimentares (*Vegetariano*, *Sem glúten*), sugestões de acompanhamento (*upsell*) e upload de imagens.
- **Pedidos & Sincronização em Tempo Real (WebSockets):**
  - Receção de pedidos submetidos na mesa (com suporte a carrinho partilhado) e transição de estados (`PENDING` → `PREPARING` → `READY` → `DELIVERED`).
  - Atualização automática de stock e notificações em direto para o painel do gestor, terminal KDS e clientes na mesa.
- **QR Codes & Mesas:** Geração e gestão de mesas individuais com tokens opacos associados ao estabelecimento.
- **Faturação & Subscrições:** Integração com Stripe para subscrições mensais, portal de faturação e webhooks de pagamento.
- **Administração Global (`Super-Admin`):** Gestão centralizada de restaurantes, utilizadores, ligações ativas, auditoria, impersonação de apoio e definições globais (fuso horário, moeda e valor base de subscrição).

## Stack Tecnológica

- **Runtime & Framework:** Node.js 22 + Fastify 5 + TypeScript + Zod
- **Base de Dados & ORM:** PostgreSQL + Prisma 7
- **Tempo Real:** `@fastify/websocket`
- **Pagamentos:** Stripe
- **E-mail:** Nodemailer (SMTP)
- **Upload de Media:** Cloudinary

## Pré-requisitos

- Node.js `>= 22`
- PostgreSQL `>= 15`
- Conta Stripe (opcional em desenvolvimento) e servidor SMTP para envio de e-mails

## Instalação e Configuração

1. **Clonar o repositório e instalar dependências:**

```bash
git clone https://github.com/tiagoemiliodsantos/qr-menu-api.git
cd qr-menu-api
npm install
```

2. **Configurar variáveis de ambiente:**

Cria um ficheiro `.env` na raiz do projeto com base no `.env.example`:

```env
PORT=3333
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/qr-menu"
JWT_SECRET="troque-este-segredo-por-um-valor-longo"

# Origens permitidas (separadas por vírgula) e URL público do frontend
CORS_ORIGIN="http://localhost:3000"
PUBLIC_APP_URL="http://localhost:3000"

# Super-Admin inicial (opcional, usado no seed)
SUPER_ADMIN_EMAIL=""
SUPER_ADMIN_PASSWORD=""

# SMTP (Envio de códigos de reposição e convites)
SMTP_HOST="smtp.exemplo.com"
SMTP_PORT=587
SMTP_USER="seu-email@exemplo.com"
SMTP_PASS="sua-senha-smtp"
SMTP_FROM="QR Menu <seu-email@exemplo.com>"

# Stripe (Opcional em desenvolvimento)
STRIPE_SECRET_KEY=""
STRIPE_WEBHOOK_SECRET=""

# Cloudinary (Opcional em desenvolvimento)
CLOUDINARY_CLOUD_NAME=""
CLOUDINARY_API_KEY=""
CLOUDINARY_API_SECRET=""
```

> Em produção (`NODE_ENV=production`), `CORS_ORIGIN` é obrigatório e `PUBLIC_APP_URL` (ou uma origem pública em `CORS_ORIGIN`) não pode apontar para `localhost`.

3. **Executar as migrações e popular dados de demonstração (opcional):**

```bash
npx prisma generate
npm run db:deploy
npm run seed
```

4. **Iniciar o servidor em modo de desenvolvimento:**

```bash
npm run dev
```

A API fica disponível em `http://localhost:3333` e, fora de produção, a documentação Swagger/OpenAPI fica em `http://localhost:3333/docs`.

### Contas locais de demonstração (`npm run seed`)

| Papel | Email | Palavra-passe |
| --- | --- | --- |
| Gestor (`ADMIN`) | `owner@casa-da-praca.local` | `owner123` |
| Cozinha (`KITCHEN`) | `staff@casa-da-praca.local` | `staff123` |

> Usar apenas em ambiente de desenvolvimento.

## Scripts Disponíveis

| Script | O que faz |
| --- | --- |
| `npm run dev` | Inicia o servidor em modo desenvolvimento com hot-reload (`tsx watch`). |
| `npm run build` | Gera o cliente Prisma e compila TypeScript para `dist/`. |
| `npm start` | Executa a versão compilada (`dist/server.js`) em produção. |
| `npm run db:deploy` | Aplica as migrações Prisma (`prisma migrate deploy`). |
| `npm run seed` | Popula o restaurante de demonstração e o super-admin (idempotente). |
| `npm test` | Executa os testes de fluxo e segurança (usa uma base à parte de produção). |
| `npx prisma studio` | Abre a interface visual para inspecionar a base de dados. |

## Produção

```bash
npm ci
npm run build
npm run db:deploy
NODE_ENV=production npm start
```

Com `NODE_ENV=production`, o Swagger não é exposto e o servidor encerra ligações WebSocket, Fastify e Prisma de forma limpa em `SIGINT`/`SIGTERM`.

## Estrutura Geral

```text
src/
├── lib/           # Prisma, WebSockets, e-mail, Cloudinary, auditoria, privacidade e URLs
├── middlewares/   # Autenticação JWT e verificação de funções (RBAC)
├── modules/       # Domínios (auth, restaurants, menu, carts, orders, billing, platform, uploads)
├── plugins/       # Plugins Fastify (JWT auth e Swagger/OpenAPI em desenvolvimento)
├── app.ts         # Construção da instância Fastify, CORS, Helmet e registo de rotas
└── server.ts      # Ponto de entrada e shutdown gracioso
```
