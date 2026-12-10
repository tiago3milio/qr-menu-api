# QR Menu API

API do QR Menu. Gere contas, ementas, mesas, pedidos e a subscrição de cada restaurante. O cliente público e os painéis vivem no repositório `qr-menu-web` e falam com esta API.

Stack: Node.js, Fastify 5, Prisma 7, PostgreSQL, Zod. Autenticação por JWT. Pedidos da cozinha e da mesa seguem por WebSocket.

## Requisitos

- Node.js 22
- PostgreSQL
- npm

## Arranque local

```bash
cp .env.example .env
npm install
npx prisma generate
npm run db:deploy
npm run seed
npm run dev
```

A API escuta em `0.0.0.0:3333`. Fora de produção, o OpenAPI fica em `http://localhost:3333/docs`.

`db:deploy` aplica as migrações já existentes. Não cria a base: o PostgreSQL tem de ter a base indicada em `DATABASE_URL` antes deste passo.

`seed` é idempotente. Cria o restaurante de demonstração `casa-da-praca` se ainda não existir, e o super-admin se `SUPER_ADMIN_EMAIL` e `SUPER_ADMIN_PASSWORD` estiverem definidos. A password do super-admin tem de ter pelo menos 10 caracteres, com letra e número.

Contas locais do restaurante de demonstração:

| Papel | Email | Password |
| --- | --- | --- |
| Gestor (`ADMIN`) | `owner@casa-da-praca.local` | `owner123` |
| Cozinha (`KITCHEN`) | `staff@casa-da-praca.local` | `staff123` |

Estas passwords servem só para desenvolvimento. Não as uses noutro ambiente.

## Scripts

| Script | O que faz |
| --- | --- |
| `npm run dev` | Arranca com `tsx watch`. |
| `npm run build` | Gera o cliente Prisma e compila para `dist/`. |
| `npm start` | Corre `dist/server.js`. |
| `npm run db:deploy` | Aplica migrações (`prisma migrate deploy`). |
| `npm run seed` | Corre `prisma/seed.ts`. |
| `npm test` | Corre os testes de fluxo e de segurança. |

Os testes escrevem na base de `DATABASE_URL`. Usa uma base à parte da que tiveres com dados reais.

## Variáveis de ambiente

Obrigatórias para o processo arrancar:

| Variável | Função |
| --- | --- |
| `DATABASE_URL` | Ligação PostgreSQL. |
| `JWT_SECRET` | Segredo de assinatura dos tokens. |
| `CORS_ORIGIN` | Origens permitidas, separadas por vírgula. |

Em desenvolvimento, origens em `localhost` e em redes privadas também são aceites. Em produção só contam as origens de `CORS_ORIGIN`.

Opcionais:

| Variável | Função |
| --- | --- |
| `PORT` | Porta HTTP. Omissão: `3333`. |
| `PUBLIC_APP_URL` | URL do site, usada nos emails e no retorno do Stripe. Omissão: `http://localhost:3000`. |
| `SUPER_ADMIN_EMAIL` | Email do super-admin criado pelo seed. |
| `SUPER_ADMIN_PASSWORD` | Password desse super-admin. |
| `SUPER_ADMIN_NAME` | Nome. Omissão: `Super Admin`. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | SMTP para códigos de reposição de password. Sem estes valores, esse fluxo responde que o email não está configurado. |
| `STRIPE_SECRET_KEY` | Chave secreta Stripe. Sem ela, a faturação responde que não está configurada. |
| `STRIPE_WEBHOOK_SECRET` | Segredo do endpoint de webhooks. |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Upload de imagens. Sem estas variáveis, o upload responde que não está configurado. |

O preço mensal não vem do ambiente. Fica em `platform_settings.monthly_price_cents`, com omissão de 2900 (29,00 EUR), e o super-admin altera-o na plataforma.

Não commits o ficheiro `.env`.

## Superfície

Tudo o que a aplicação expõe está sob `/api`.

| Área | Responsabilidade |
| --- | --- |
| `/api/auth` | Registo, login, reposição de password, equipa, exportação e eliminação de conta. |
| Restaurantes e mesas | Perfil do estabelecimento, QR e limite de mesas. |
| Menu | Categorias, pratos, stock, horários e sugestões. |
| Pedidos | Criação a partir da mesa, estados e avaliação depois da entrega. |
| Faturação | Checkout Stripe e webhook de subscrição. |
| Plataforma | Restaurantes, utilizadores, preço, auditoria e impersonação. Reservado a `SUPER_ADMIN`. |
| Uploads | Imagens do estabelecimento e dos pratos. |

Papéis: `SUPER_ADMIN`, `ADMIN` e `KITCHEN`.

O estado de um pedido só avança nesta ordem: `PENDING`, `PREPARING`, `READY`, `DELIVERED`.

## Produção

```bash
npm ci
npm run build
npm run db:deploy
NODE_ENV=production npm start
```

Com `NODE_ENV=production` a documentação Swagger não é registada. O processo trata `SIGINT` e `SIGTERM`: fecha os WebSockets, o Fastify e a ligação Prisma.
