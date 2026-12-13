# 🗺️ Roadmap — Itacaré TCG

Este documento estabelece o plano de evolução estratégica e técnica do **Itacaré TCG**, marketplace de Trading Card Games da Bahia e do Brasil.

---

## 📍 Status Atual (Concluído)

- [x] **Marketplace Multi-Vendedor**: Lojistas oficiais e vendedores locais com painel de vendas e isolamento por loja.
- [x] **Checkout Seguro & Mercado Pago OAuth por Lojista**: Integração com Mercado Pago (Checkout Pro + Pix Transparente) com conexão OAuth em 1 clique direto na conta MP de cada lojista (zero retenção na plataforma + baixa automática de estoque via webhook), Pix EMV nativo, aviso de compra multi-loja e frete Melhor Envio.
- [x] **Importação Arquivada de Loja MYP Cards**: Varredura em tempo real via SSE da vitrine pública do lojista no MYP Cards, arquivamento prévio, ajuste em lote e publicação/pausa 100% manuais.
- [x] **Performance & UX Editorial**: Compressão gzip nativa, code-splitting de rotas (`-35%` no bundle inicial), índices compostos MongoDB, cache com deduplicação in-flight e aba de Vendas redesenhada em layout editorial masonry.
- [x] **Continuidade & Governança**: Espelhamento contínuo automatizado para repositório do cliente (`itacaretcg/Itacare-TCG`), dossiê da plataforma, guia do cofre de senhas e valuation.
- [x] **SEO Técnico & Indexação**: Sitemap dinâmico SSR, Schema.org (`WebSite` + `OnlineStore` + `Product`), OpenGraph, `robots.txt` e verificação no Google Search Console.
- [x] **Favicon Multi-Plataforma**: Ícones oficiais em `.ico`, `.png` (48x48 e 192x192) e `apple-touch-icon`.
- [x] **Sets e Coleções Completas**: Venda de set inteiro como produto único, editor de cartas com preço por carta e publicação "só avulsas".
- [x] **Descoberta de Vendedores**: Vitrine com abas (avulsas, produtos, edições), filtros de ofertas e avaliação em 3 critérios (envio, embalagem, exatidão).
- [x] **Leilões**: Lances automáticos (proxy bidding), anti-sniping, sala ao vivo via SSE, spoilers de lote, conversão do arremate em pedido e proteção anti-calote de 24h.
- [x] **Cupons de Desconto**: Percentual, valor fixo e frete grátis, com validade, limite de usos e pedido mínimo. O desconto vale só para produtos da loja oficial.
- [x] **Retirada com Prazo**: Pedido de retirada sem pagamento cancelado em 30 min, com estoque devolvido e e-mail ao comprador.
- [x] **Operação e Segurança**: Alertas de erro, deploy e segurança via Telegram/WhatsApp, CSP e CORS travados, analytics sem cookie.

---

## 🚀 Fase 1: Cotação e Catálogo Nacional (Concluído)

O objetivo desta fase é acelerar o cadastro de estoque pelos lojistas e garantir que o catálogo use termos e artes oficiais em Português do Brasil.

- [x] **1. Preço Sugerido de Mercado com 1 Clique (`Price Guidance`)**
  - **Problema:** Vendedores precisam pesquisar manualmente em outros sites para definir o preço de venda de cada carta.
  - **Solução:** Ao buscar e selecionar qualquer carta nos modais de produto (`ProductModal.tsx` e `SellerProductModal.tsx`), o sistema exibe em tempo real:
    - 🏷️ Menor preço ativo no mercado nacional (BRL)
    - 📊 Preço médio praticado
    - Botão **"Usar Preço Sugerido"** para preencher o input de valor instantaneamente.
  - **Impacto:** Redução de 80% no tempo de precificação e maior competitividade na plataforma.

- [x] **2. Catálogo e Imagens em Português do Brasil (PT-BR)**
  - **Problema:** Bases internacionais trazem apenas nomes e artes em inglês, dificultando a busca de cartas lançadas pela Copag no Brasil.
  - **Solução:** Integrar provedores nacionais com imagens em alta definição e nomes em português (ex: *"Charizard Radiante"* em vez de *"Radiant Charizard"*), com fallback resiliente para as fontes existentes.
  - **Impacto:** Melhor indexação local e experiência mais familiar para colecionadores e jogadores brasileiros.

---

## 📷 Fase 2: Scanner e Cartas Graduadas (Próxima Fase)

- [ ] **3. Scanner de Cartas por Câmera / Foto (`Vision Recognition`)**
  - Integração de visão computacional na tela do vendedor (webcam ou câmera do celular).
  - Enquadramento com guia visual (proporção 63 × 88) e detecção automática de borda.
  - Leitura de OCR do código e número do colecionador (ex: `4/102`).
  - Preenchimento automático de todos os campos do produto (jogo, coleção, número, raridade, arte oficial).

- [ ] **4. Suporte a Cartas Graduadas (Slabs / Graded Cards)**
  - Campos específicos para certificadoras: **PSA**, **BGS (Beckett)**, **CGC**, **TAG**.
  - Campo de nota numérica (`1` a `10`) e subtipos (`Gem Mint`, `Pristine`, `Auto`).
  - Badges visuais diferenciados nos cards de listagem com destaque de autenticidade.

---

## 📈 Fase 3: Liquidez e Mercado Avançado (Futuro)

- [ ] **5. Sistema "Quero Comprar" (Bids / Livro de Desejos)**
  - O comprador pode cadastrar uma oferta aberta: *"Pago R$ 75 nesta carta"*.
  - Notificação instantânea para todos os vendedores que possuem estoque ou interesse em vender.
  - Aceite de lance com 1 clique pelo vendedor, gerando pedido e checkout imediato.

- [ ] **6. Histórico de Preços e Gráfico de Tendência**
  - Gráfico na página de detalhes da carta com histórico de vendas dos últimos 30 e 90 dias.
  - Indicador de valorização / desvalorização percentual do mercado.

---

*Última atualização: Dezembro de 2026*
