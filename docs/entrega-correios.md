# Entrega via Correios (Melhor Envio)

## O que existe hoje

Duas regiões de entrega cadastradas em `Settings.deliveryOptions` (editável em Admin → Configurações → Entregas), cada uma com um flag `quotedByCep`:

- **`itacare`** (`quotedByCep: false`) — entrega local por moto/retirada, prazo e taxa fixos, mostrados direto (não precisa de CEP).
- **`costa`** (`quotedByCep: true`) — "Região & costa da Bahia (Correios)": Ilhéus, Uruçuca, Serra Grande, resto da costa e do Brasil, enviado pelos Correios. O `fee` cadastrado em Settings pra essa região **nunca é mostrado como preço garantido** — ele só serve de valor de reserva (ver abaixo).

## Calculadora de frete no carrinho

Pra região com `quotedByCep: true`, o Carrinho (`Cart.tsx`) não mostra nenhum valor fixo de cara: o comprador digita o CEP e clica "Calcular frete", que chama `POST /api/delivery/quote` (`{ deliveryId, zip }` → `{ fee, days, estimated }`). O botão "Finalizar compra" fica desabilitado até ter uma cotação (a menos que o carrinho já tenha atingido o `freeAbove`, aí nem precisa calcular — frete grátis direto).

- Se `Settings.melhorEnvioToken` estiver configurado, a rota chama `quoteCorreios()` (`melhorEnvio.ts`) de verdade e devolve `estimated: false`.
- Sem token, ou se a cotação falhar (CEP inválido, API fora do ar, erro de rede), devolve o `fee` fixo cadastrado com `estimated: true` — a UI mostra "Frete estimado" em vez de "Frete pelos Correios", deixando claro que não é o valor exato.

`quoteCorreios()` monta o pacote a partir das **categorias** do carrinho (`packageForItems()` em `melhorEnvio.ts`) — não existe peso/dimensão por produto individual, mas cada categoria tem um peso/tamanho típico cadastrado (`CATEGORY_PACKAGE`): carta avulsa e booster usam o envelope mínimo que a Correios aceita, deck e acessório um tamanho médio, e TCG Box uma caixa bem maior e mais pesada. O peso final é a soma real de tudo que tem no carrinho; o tamanho usado é o da maior categoria presente (ex.: box + carta = cota como caixa de box, assume que cabe tudo junto). Testado: um carrinho só com booster cotou R$12,76/10 dias; o mesmo carrinho com um TCG Box a mais subiu pra R$17,72/5 dias — a cotação já reage ao que realmente está na sacola.

## Checkout (POST /api/orders)

O checkout **recota do zero** server-side — nunca confia no valor que a calculadora mostrou no carrinho:

1. Se `delivery.quotedByCep` e houver token configurado, usa o `zip` que veio no corpo da requisição (o mesmo CEP que o comprador digitou na calculadora); se não vier, cai pro CEP salvo no perfil (`User.address.zip`) como reserva.
2. Qualquer falha (sem token, sem CEP, API fora do ar) cai silenciosamente pro `fee` fixo — o checkout nunca quebra por causa disso.
3. A regra de frete grátis (`freeAbove`, hoje R$ 1.000 pra `costa`) se aplica por cima do valor cotado ou fixo, tanto faz — bate o threshold, frete fica R$ 0 mesmo que o custo real pros Correios seja maior (a loja absorve a diferença, é a regra de negócio pedida).

O token nunca é usado via contrato direto com os Correios (SIGEP/cartão de postagem) — o Melhor Envio é quem fala com os Correios por baixo, o que evita a burocracia de abrir contrato empresarial só pra isso.

## Limitações conhecidas / próximos passos

- O peso/tamanho é por **categoria**, não por produto exato — um "TCG Box" genérico sempre cota como caixa grande, mesmo que dois boxes de jogos diferentes pesem coisas um pouco diferentes na vida real. Pra ficar 100% exato precisaria de peso/dimensão por produto (campo novo no cadastro, mais trabalho pro vendedor) — decisão consciente de não fazer isso agora (ver conversa que levou a essa escolha).
- Sandbox (`melhorEnvioSandbox: true`) usa `sandbox.melhorenvio.com.br` e token de teste — tem que trocar pra produção (desmarcar o checkbox + token de produção) antes de cobrar frete de verdade.

## Depois que o cliente paga: gerar a etiqueta de verdade

Cotar (acima) só diz quanto custa e quantos dias leva — não compra o frete nem gera etiqueta. Isso é
feito pelo admin, centralizado (só existe UM token Melhor Envio, configurado pela plataforma, igual
só o admin confirma Mercado Pago — não cada vendedor com conta própria).

**Onde**: aba Pedidos do admin → abrir um pedido com entrega `quotedByCep` → cada grupo de pagamento
já pago mostra um botão "Gerar etiqueta". `buyShippingLabel()` (`melhorEnvio.ts`) faz as 3 chamadas
da API do Melhor Envio em sequência:

1. **`POST /me/cart`** — adiciona o envio ao carrinho deles. Diferente da cotação (só CEP), aqui vai
   endereço **completo** dos dois lados — rua, número, bairro, cidade, UF, nome e documento
   (CPF/CNPJ) de quem envia e de quem recebe. O destino vem de `User` (nome/telefone/e-mail/cpf) +
   `User.address` (rua/número/bairro/UF/CEP) + `User.city` do **comprador**.
   A origem depende de quem é o vendedor daquele grupo: pra **loja oficial**, vem dos campos
   `origin*` em `Settings` (Admin → Configurações → "Frete via Correios") — o endereço da operação.
   Pra **vendedor avulso**, o pacote está fisicamente na casa/loja dele, não na sede — então a
   origem vem do `User.address` do próprio dono da loja (`Seller.userId`), reaproveitando o mesmo
   endereço que ele já preenche no perfil (`Profile.tsx`). Se esse vendedor não tiver endereço
   completo no perfil, o endpoint recusa com mensagem clara pedindo pra ele completar antes.
2. **`POST /me/shipment/checkout`** — paga o frete usando o **saldo da carteira do Melhor Envio**
   (não é cartão de crédito direto — precisa ter colocado dinheiro nessa carteira antes, por
   Pix/boleto, no próprio painel deles). Sem saldo, falha aqui. É sempre o saldo da conta
   **da plataforma** (só existe um token), não do vendedor avulso — ele não paga nada disso.
3. **`POST /me/shipment/generate`** — **assíncrono**: a primeira resposta só confirma que entrou na
   fila ("processando"), não devolve o rastreio na hora. `buyShippingLabel()` tenta de novo a cada
   2,5s por até 5 vezes (`checkShipmentStatus()`, que lê `GET /me/orders/:id`); se ainda não tiver
   saído nesse tempo, salva o `melhorEnvioId` mesmo assim (o frete **já foi pago**, isso não pode
   se perder) e marca como pendente. O admin vê "Frete pago, etiqueta processando..." com um botão
   **"Verificar etiqueta"** pra reconsultar sem comprar de novo — o pedido de pagar duas vezes é
   bloqueado (`group.melhorEnvioId` já setado barra um novo "Gerar etiqueta").
   Quando pronto: `tracking` vem no campo `tracking` do pedido, e o PDF/JPEG/ZPL da etiqueta vêm em
   `files` (um objeto numerado, não array — `files["1"].pdf`). Esse link do PDF é um S3 pré-assinado
   com validade de ~30 minutos — guardamos o "último conhecido" em `labelUrl`, mas se expirar,
   "Verificar etiqueta" de novo gera um link fresco (não precisa comprar de novo).
   Salvos em `OrderPaymentGroup.trackingCode`/`labelUrl`/`melhorEnvioId`/`shippedAt`. O vendedor
   recebe uma notificação ("Etiqueta de envio pronta!" ou, se ainda processando, um aviso pra
   conferir depois) e vê o link pra baixar/imprimir na aba Vendas do próprio painel — é ele quem
   leva o pacote fisicamente pra uma agência dos Correios ou agenda coleta pelo painel do Melhor
   Envio (a plataforma só paga o frete, não despacha por ele).

O comprador vê o código de rastreio (com link direto pro `rastreamento.correios.com.br`) na ficha
do pedido assim que a etiqueta fica pronta.

**Status (2026-10-23): testado de ponta a ponta no Sandbox real, com sucesso.** Pedido de teste com
vendedor avulso (endereço de Ilhéus) + comprador (endereço de Itacaré), categoria "box": cotação
real (PAC R$21,11/6-7 dias), checkout debitou a carteira sandbox, geração ficou "processando" por
mais de 20s (comportamento assíncrono real, não bug), "Verificar etiqueta" trouxe o rastreio
**PZ55967074BR** e o PDF real da etiqueta (peso 700g, bate com a categoria "box", contrato do
Melhor Envio, código de barras, campo de assinatura do recebedor). Token de API gerado em Sandbox →
Integrações → Permissões de acesso → "Gerar token" (não "Cadastrar aplicativo", que é só pra quem
vai ter outras contas autorizando um app OAuth — aqui é token pessoal direto pra conta própria).
Pegadinhas de teste encontradas no caminho (não são bugs do app): a API do Melhor Envio valida CEP
de verdade (CEP inventado é rejeitado) e CPF com dígito verificador válido, e **remetente e
destinatário não podem ter o mesmo CPF**.
