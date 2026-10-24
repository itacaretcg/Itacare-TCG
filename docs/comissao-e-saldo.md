# Comissão, saldo e saque do vendedor

Documenta como funciona a cobrança de comissão sobre produto lacrado/deck de vendedores comuns,
o fluxo de dinheiro por trás disso e a rede de segurança. Leia isto antes de mexer em qualquer
coisa que toque pagamento, `Seller.balance*`, `paymentGroups` ou os arquivos listados no final.

## Regra de negócio

- **Quem paga comissão:** só vendedor comum (`Seller.isOfficial === false`). A loja oficial nunca
  paga (a receita já é da própria plataforma).
- **O que paga comissão:** produto lacrado e deck (`booster`, `box`, `acessorio`, `deck`). Carta
  avulsa (`single`) nunca paga — decisão deliberada, é o diferencial competitivo contra
  TCGplayer/Cardmarket, que cobram até de carta avulsa.
- **Taxa:** decrescente por volume vitalício de unidades (lacrado/deck) **entregues** — não por
  valor em R$, por unidade vendida:

  | Unidades entregues | Taxa |
  |---|---|
  | 0–9 | 10% |
  | 10–24 | 9% |
  | 25–49 | 8% |
  | 50–99 | 7% |
  | 100–199 | 6% |
  | 200+ | 5% (piso) |

  A taxa aplicada a uma venda é a do degrau do vendedor **no momento em que a comissão é
  calculada** (não muda retroativamente se ele subir de nível depois). Ver `commissionTierForUnits`
  em `backend/src/commission.ts`.
- **Base de cálculo:** só o subtotal dos itens com taxa, nunca o frete — o vendedor fica com 100%
  do frete e com 100% de qualquer item de carta avulsa que esteja no mesmo grupo.

Pesquisa de mercado que embasou esses números (TCGplayer ~10,75%, Cardmarket ~11%, MyPcards 7%→1%
decrescente, LigaSegura com retenção/repasse protegido) está registrada só na conversa que criou
isso — não repetida aqui porque fica desatualizada rápido; o que importa é o modelo, documentado
abaixo.

## Por que não dá pra só "descontar 10%" sem mexer no pagamento

Antes dessa mudança, vendedor comum recebia via **Pix direto**: o comprador paga um BR Code com a
chave Pix do próprio vendedor, e a plataforma nunca vê esse dinheiro — só gera o QR Code. Não tem
como reter uma comissão de algo que nunca passa pela sua conta.

A solução (mesmo modelo usado por LigaPokemon/LigaSegura e MyPcards): produto lacrado/deck de
vendedor comum deixa de usar Pix direto e passa a usar **Mercado Pago da própria plataforma** (o
mesmo Checkout Pro que a loja oficial já usava) — o comprador paga pra conta da plataforma, que
depois repassa ao vendedor (líquido da comissão) via Pix, sob pedido dele.

Carta avulsa continua Pix direto, sem nenhuma mudança — só passa pela plataforma o que paga
comissão.

## Como um grupo de pagamento é decidido

Um pedido pode ter vários vendedores; cada um vira um "grupo de pagamento"
(`Order.paymentGroups`, ver `models.ts`). A decisão de método (`checkoutSchema` em `index.ts`,
rota `POST /api/products`... na verdade `POST /api/orders`) é:

```
grupo.method = 'mercadopago' se (vendedor é oficial) OU (algum item do grupo é lacrado/deck)
             = 'pix_direto' caso contrário (só carta avulsa, vendedor comum)
```

Importante: **um grupo pode misturar carta avulsa com produto lacrado** se o vendedor vendeu os
dois no mesmo carrinho — nesse caso o grupo inteiro vira `mercadopago` (não dá pra split de
pagamento dentro do mesmo grupo), mas a comissão na liberação só é calculada em cima dos itens
lacrados/deck daquele grupo, carta avulsa dentro dele passa de graça.

Um pedido pode ter **mais de um grupo `mercadopago` ao mesmo tempo** (ex.: item da loja oficial +
item lacrado de um vendedor comum no mesmo carrinho). Por isso o par `(orderId, sellerId)`
identifica um grupo, nunca só `orderId` sozinho — ver próxima seção.

## Ciclo de vida do saldo de um grupo `mercadopago`

```
pedido criado                 grupo.status = 'pendente', nada creditado ainda
        │
        ▼
Mercado Pago confirma pgto    grupo.status = 'pago'
(webhook mp/webhook)          seller.balancePending += grupo.amount   (dinheiro "a liberar")
        │
        ▼
pedido marcado "entregue"     se grupo.status === 'pago':
(admin, ou rede de segurança)   - calcula comissão (tier atual do vendedor)
                                 - grava 1 CommissionLedgerEntry por item com taxa
                                 - seller.balancePending -= grupo.amount
                                 - seller.balanceAvailable += (grupo.amount - comissão)
                                 - seller.feeUnitsSold += unidades vendidas no grupo
                                 - grupo.released = true
```

**Dois eventos independentes, qualquer ordem:** o pagamento pode confirmar antes ou depois do
pedido ser marcado como entregue — os dois podem disparar a liberação, e `grupo.released`
garante que só acontece uma vez, não importa qual dos dois chega primeiro:

- `PATCH /api/admin/orders/:id` (index.ts), ao marcar `entregue` → `releaseDeliveredOrderGroups(order)`
  → tenta liberar todos os grupos do pedido; grupo ainda não pago é ignorado (fica pra quando
  o webhook confirmar).
- `POST /api/payments/mp/webhook` (payments.ts), ao confirmar pagamento → se o pedido **já**
  estava `entregue`, libera esse grupo na hora, sem esperar um novo PATCH.

Ambos chamam a mesma função: `releasePaymentGroupCommission(order, group)` em `commission.ts`.

### Por que `(orderId, sellerId)` e não só `orderId`

`POST /api/payments/mp/preference` e o webhook do Mercado Pago (`external_reference`) carregam
`"<orderId>:<sellerId>"`, não só o id do pedido. Motivo: como um pedido pode ter mais de um grupo
`mercadopago` (loja oficial + vendedor comum no mesmo carrinho), só o `orderId` não diz qual dos
grupos aquele pagamento específico cobre — sem o `sellerId`, o backend sempre acharia o primeiro
grupo que encontrasse, e o segundo vendedor nunca receberia a confirmação de pagamento dele.
Webhook aceita o formato antigo `"orderId"` sozinho (sem `:`) por compatibilidade com pedidos
criados antes dessa mudança — nesse caso pega o único grupo Mercado Pago que existir.

## Rede de segurança (liberação por tempo)

Se o comprador nunca confirmar/o admin esquecer de marcar como entregue, o vendedor não fica
preso pra sempre: `releaseOverdueOrders()` (`commission.ts`) roda **dentro do próprio processo
Node** (`scheduleCommissionSafetyNet` em `index.ts`, uma vez no boot e depois a cada 6h — sem
infra de cron nova) e libera sozinho qualquer grupo com:

- pagamento já confirmado (`status === 'pago'`) — nunca libera dinheiro que nunca chegou;
- pedido criado há mais de **15 dias** (`SAFETY_NET_DAYS` em `commission.ts`) e ainda não
  `entregue`/`cancelado`;
- ainda não liberado (`released === false`).

Importante: isso **nunca muda `order.status`** — só mexe no saldo. O pedido continua mostrando o
status real (ex.: "confirmado") pro comprador; só o vendedor já recebe o saldo liberado.

**Limitação conhecida:** como roda dentro do processo Node (não é um cron de verdade), só
funciona enquanto o processo fica no ar continuamente. Se o deploy reinicia o processo com
frequência (não é o caso normal de um Web Service sempre ativo no Render), o intervalo reinicia
mas a checagem imediata no boot (`run()` antes do `setInterval`) garante que nada fica esquecido
por muito tempo mesmo assim.

## Saque (retirada do saldo disponível)

Modelo manual, igual LigaSegura/MyPcards — sem integração de payout automático:

1. Vendedor pede saque (`POST /api/sellers/me/withdrawals`, valor ≤ `balanceAvailable`) → o valor
   sai do saldo disponível **na hora** (reservado) e cria um `WithdrawalRequest` (`pendente`).
2. Admin recebe notificação, manda o Pix **por fora** (manualmente, pela própria conta
   Mercado Pago/banco da empresa) e marca como `pago` no painel (`Admin.tsx`, aba Vendedores).
3. Se recusar (`recusado`), o valor volta pro `balanceAvailable` do vendedor.

Não existe payout automático via API do Mercado Pago — é decisão deliberada pra não precisar de
cada vendedor conectar a própria conta Mercado Pago (ver discussão que motivou isso: facilita
cadastro, mesmo modelo que concorrentes brasileiros usam).

## Onde cada coisa mora no código

| O quê | Arquivo |
|---|---|
| Regra de comissão, tiers, liberação, rede de segurança | `backend/src/commission.ts` |
| Schema: `Seller.balancePending/balanceAvailable/feeUnitsSold`, `Order.paymentGroups[].released`, `CommissionLedgerEntry`, `WithdrawalRequest` | `backend/src/models.ts` |
| Checkout: decide `mercadopago` vs `pix_direto` por grupo | `backend/src/index.ts` (`POST /api/orders`) |
| Marca pedido entregue → dispara liberação | `backend/src/index.ts` (`PATCH /api/admin/orders/:id`) |
| Preference por `(orderId, sellerId)`, webhook de confirmação | `backend/src/payments.ts`, `backend/src/mercadopago.ts` |
| Boot da rede de segurança (setInterval) | `backend/src/index.ts` (`scheduleCommissionSafetyNet`, chamado em `main()`) |
| Endpoints do vendedor (taxa/saldo, pedir saque) | `GET/POST /api/sellers/me/commission`, `/api/sellers/me/withdrawals` |
| Endpoints do admin (taxa por vendedor, saques, extrato) | `GET /api/admin/sellers` (campo `commissionRatePercent`), `/api/admin/withdrawals`, `PATCH /api/admin/withdrawals/:id`, `GET /api/admin/commission/ledger` |
| Painel do vendedor (taxa, progresso, saldo, pedir saque) | `frontend/src/pages/SellerDashboard.tsx` (`CommissionPanel`) |
| Painel do admin (saques pendentes, extrato) | `frontend/src/pages/Admin.tsx` (`WithdrawalsPanel`, `CommissionLedgerPanel`) |

## O que fica de fora deliberadamente (não é bug esquecido)

- **Estorno automático em cancelamento pós-entrega:** se um pedido já liberado (`entregue` +
  `released: true`) depois é cancelado (disputa, chargeback), o saldo **não** é automaticamente
  descontado de volta do vendedor. Precisa ajuste manual do admin. LigaSegura tem cláusula
  contratual pra isso (claw-back); aqui não foi implementado porque exigiria modelar
  reembolso/chargeback de verdade primeiro — não construir isso especulativamente agora.
- **Tiers e categorias com taxa são uma constante no código** (`commission.ts`), não configurável
  pelo admin pela UI. Mudar a tabela de comissão hoje é editar `commission.ts` e reiniciar o
  backend — não existe uma tela de configuração pra isso ainda.
- **Sem payout automático via Mercado Pago** (ver seção Saque acima) — é manual por decisão, não
  por limitação técnica.

## Como testar isso localmente sem credencial do Mercado Pago

Sem `MP_ACCESS_TOKEN` configurado em `backend/.env`, `mpEnabled` fica `false` e qualquer tentativa
de pagar via Mercado Pago responde 503 — o que é o comportamento correto (não dá pra testar o
checkout de verdade sem credencial). Pra validar a lógica de comissão sem isso, simule o que o
webhook faria diretamente contra o banco (é assim que foi validado ao construir isso):

```ts
// dentro de um script tsx em backend/scripts/ (apagar depois de usar)
import { releasePaymentGroupCommission } from '../src/commission.js';
// ache o pedido, marque group.status = 'pago' manualmente, credite balancePending,
// e chame releasePaymentGroupCommission(order, group) — exatamente o que o webhook faz.
```
