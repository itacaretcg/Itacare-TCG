# Itacaré TCG

Marketplace multi-vendedor de Trading Card Games (Pokémon, Yu-Gi-Oh! etc.) de Itacaré — Bahia, Brasil. Lojistas oficiais e vendedores avulsos anunciam cartas, selados e coleções completas num catálogo único, com checkout, frete e split financeiro integrados.

## Stack

- **Backend**: Node.js + Express + TypeScript, MongoDB/Mongoose, Zod
- **Frontend**: React 18 + Vite + TypeScript, React Router
- **Pagamentos**: Mercado Pago (cartão + Pix EMV nativo)
- **Frete**: Melhor Envio (cotação e etiqueta)
- **Mídia**: Cloudinary
- **E-mail**: Brevo
- **Deploy**: Render (`render.yaml`), build único servindo backend + frontend

Monorepo com npm workspaces (`backend/`, `frontend/`).

## Funcionalidades principais

- Catálogo nacional de cartas (Pokémon TCG, selados, sets completos) com preço sugerido de mercado (MYP)
- Painel de vendedor: estoque, pedidos, saldo e comissão por loja
- Checkout com Mercado Pago/Pix e cálculo de frete via Melhor Envio
- Avaliações, notificações e página de descoberta de vendedores
- SEO técnico: sitemap SSR, Schema.org, OpenGraph, `robots.txt`
- Painel admin com exclusão em cascata controlada (produto/pedido/usuário)

Veja o roadmap de evolução em [ROADMAP.md](ROADMAP.md) e detalhes de domínio em [docs/](docs/).

## Como rodar localmente

Pré-requisitos: Node.js 20+, MongoDB (local via Docker ou Atlas).

```bash
# instalar dependências do monorepo
npm install

# subir MongoDB local (opcional, se não usar Atlas)
docker-compose up -d

# rodar backend + frontend juntos (hot reload)
npm run start:dev
```

Crie um `.env` em `backend/` com, no mínimo:

```
MONGODB_URI=
JWT_SECRET=
SITE_URL=http://localhost:5173
ADMIN_EMAIL=
BREVO_API_KEY=
BREVO_SENDER_EMAIL=
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
MP_ACCESS_TOKEN=
POKEMONTCG_API_KEY=
MYP_API_TOKEN=
```

(Mesmas chaves usadas em produção — ver `render.yaml`.)

## Scripts úteis

```bash
npm run build          # build de backend e frontend
npm run test           # testes do backend
npm run lint:slop       # auditoria anti-slop de frontend

npm run sync-tcg-catalogs -w backend     # sincroniza catálogos de cartas
npm run sync-sealed-products -w backend  # sincroniza produtos selados
npm run upload-logo -w backend           # upload de logo pro Cloudinary
```

## Deploy

Produção no Render, branch `main`, build único (`npm install && npm run build` → `npm start`), servindo o frontend buildado a partir do próprio backend Express. Variáveis sensíveis (Mongo, JWT, Mercado Pago, Cloudinary, Brevo) ficam nas env vars do serviço, nunca em arquivo versionado.
