<div align="center">

# Itacaré TCG

**Marketplace de Trading Card Games de Itacaré — Bahia, Brasil**

Lojistas oficiais e vendedores avulsos anunciam cartas, selados e coleções completas num catálogo único, com checkout, frete e split financeiro integrados.

[![Node](https://img.shields.io/badge/Node-20%2B-339933?logo=node.js&logoColor=white)](package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](backend/tsconfig.json)
[![React](https://img.shields.io/badge/React-18.3-61DAFB?logo=react&logoColor=20232A)](frontend/package.json)
[![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose%209-47A248?logo=mongodb&logoColor=white)](backend/src/models.ts)
[![Deploy](https://img.shields.io/badge/Deploy-Render-46E3B7?logo=render&logoColor=white)](render.yaml)
[![License](https://img.shields.io/badge/License-Propriet%C3%A1rio-lightgrey)](package.json)

</div>

---

## 📑 Índice

- [Sobre](#-sobre)
- [Funcionalidades](#-funcionalidades)
- [Stack](#-stack)
- [Arquitetura](#-arquitetura)
- [Como rodar localmente](#-como-rodar-localmente)
- [Variáveis de ambiente](#-variáveis-de-ambiente)
- [Scripts](#-scripts)
- [Deploy](#-deploy)
- [Roadmap](#-roadmap)

---

## 🧭 Sobre

Itacaré TCG é o marketplace que concentra a comunidade de TCG (Pokémon, Yu-Gi-Oh! e outros) de Itacaré e do Brasil num só lugar: catálogo nacional em PT-BR, preço de mercado sugerido por carta, checkout com Pix/cartão e frete calculado automaticamente — tudo isso com múltiplos vendedores operando lado a lado, cada um com sua própria loja, estoque e saldo.

## ✨ Funcionalidades

| Área | O que faz |
|---|---|
| 🗂️ **Catálogo nacional** | Cartas, selados e sets completos em PT-BR, com preço sugerido de mercado (integração MYP) |
| 🏪 **Multi-vendedor** | Lojistas oficiais e vendedores avulsos, cada um com loja, estoque e saldo isolados |
| 💳 **Checkout** | Mercado Pago (cartão) + Pix EMV nativo |
| 🚚 **Frete** | Cotação e etiqueta via Melhor Envio |
| ⭐ **Confiança** | Avaliações de vendedor, notificações e página de descoberta |
| 🔍 **SEO técnico** | Sitemap dinâmico SSR, Schema.org, OpenGraph, `robots.txt` |
| 🛠️ **Admin** | Painel com exclusão em cascata controlada (produto/pedido/usuário) |

## 🧱 Stack

| Camada | Tecnologias |
|---|---|
| **Backend** | Node.js · Express · TypeScript · MongoDB/Mongoose · Zod |
| **Frontend** | React 18 · Vite · TypeScript · React Router |
| **Pagamentos** | Mercado Pago (cartão + Pix EMV) |
| **Frete** | Melhor Envio |
| **Mídia** | Cloudinary |
| **E-mail** | Brevo |
| **Deploy** | Render (`render.yaml`), build único servindo backend + frontend |

## 🏗️ Arquitetura

Monorepo com npm workspaces:

```
itacare-tcg/
├── backend/     # API Express + TypeScript, modelos Mongoose, integrações
│   └── src/
├── frontend/    # SPA React + Vite
│   └── src/
├── docs/        # decisões de domínio e auditorias
├── scripts/     # automações do repo (ex: lint:slop)
├── render.yaml  # config de deploy
└── docker-compose.yml  # MongoDB local
```

Veja detalhes de domínio em [docs/](docs/) e o plano de evolução em [ROADMAP.md](ROADMAP.md).

## 🚀 Como rodar localmente

Pré-requisitos: **Node.js 20+** e **MongoDB** (local via Docker ou Atlas).

```bash
# 1. instalar dependências do monorepo
npm install

# 2. subir MongoDB local (opcional, se não usar Atlas)
docker-compose up -d

# 3. rodar backend + frontend juntos (hot reload)
npm run start:dev
```

## 🔑 Variáveis de ambiente

Crie um `.env` em `backend/` (mesmas chaves usadas em produção — ver `render.yaml`):

| Variável | Uso |
|---|---|
| `MONGODB_URI` | Conexão com o banco |
| `JWT_SECRET` | Assinatura de sessão |
| `SITE_URL` | URL base pro frontend/links de e-mail |
| `ADMIN_EMAIL` | E-mail do admin |
| `BREVO_API_KEY` / `BREVO_SENDER_EMAIL` | Envio de e-mail transacional |
| `CLOUDINARY_CLOUD_NAME` / `CLOUDINARY_API_KEY` / `CLOUDINARY_API_SECRET` | Upload de imagens |
| `MP_ACCESS_TOKEN` | Mercado Pago |
| `POKEMONTCG_API_KEY` | Catálogo de cartas Pokémon |
| `MYP_API_TOKEN` | Preço sugerido de mercado |

## 📜 Scripts

| Comando | O que faz |
|---|---|
| `npm run start:dev` | Backend + frontend com hot reload |
| `npm run build` | Build de produção (backend e frontend) |
| `npm run test` | Testes do backend |
| `npm run lint:slop` | Auditoria anti-slop do frontend |
| `npm run sync-tcg-catalogs -w backend` | Sincroniza catálogos de cartas |
| `npm run sync-sealed-products -w backend` | Sincroniza produtos selados |
| `npm run upload-logo -w backend` | Upload de logo pro Cloudinary |

## ☁️ Deploy

Produção no **Render**, branch `main`, build único (`npm install && npm run build` → `npm start`), servindo o frontend buildado a partir do próprio backend Express. Variáveis sensíveis (Mongo, JWT, Mercado Pago, Cloudinary, Brevo) ficam nas env vars do serviço, nunca em arquivo versionado.

## 🗺️ Roadmap

Próximos passos (scanner de cartas por câmera, suporte a cartas graduadas, sistema de ofertas e histórico de preços) estão detalhados em [ROADMAP.md](ROADMAP.md).

---

<div align="center">

Feito com 🏖️ em Itacaré, Bahia — por <a href="https://github.com/WallCod">AlphaLabs</a>

</div>
