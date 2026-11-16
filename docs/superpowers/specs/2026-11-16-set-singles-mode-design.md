# Venda de Set Completo — modo "Apenas Avulsas" + preço por carta editável

## Intenção e porquê

Hoje, em "Vender Set Completo" (`SetFullPageEditor.tsx`), o fluxo sempre cria um
produto `category:'set'` ao publicar, mesmo que o vendedor só queira usar a
conveniência do seletor de coleção (busca + preenchimento automático de
imagem/raridade/preço) pra publicar cartas duplicadas como avulsas — sem
nenhuma intenção de montar um set pra vender. Isso nasce um produto de "set
incompleto" indesejado. Além disso, o preço de cada carta usado tanto na soma
do set quanto nas avulsas geradas automaticamente (excedente de Qtd > 1) é
travado na cotação de mercado (`getCardReferencePrice`), sem campo editável.

## Goals

- Permitir publicar **só avulsas** a partir do mesmo seletor de set, sem criar
  produto de set.
- Tornar o preço de cada carta editável, afetando tanto a soma do set quanto
  o preço das avulsas (de excedente ou do modo avulsas).

## Non-goals / Anti-goals

- Não mexe em edição de preço pós-publicação (já existe na edição normal de
  produto avulso).
- Não adiciona validação de preço mínimo/máximo além da natural (`min="0"` do
  input, sem regra de negócio nova).
- Não muda backend — reaproveita `api.createProduct` / `api.adminCreateProduct`
  / `api.bulkCreateProducts`, que já existem e já são usados por este mesmo
  componente e pelo cadastro em lote manual.

## Constraints

- Zero mudança de contrato no backend.
- Mudança cirúrgica: o arquivo principal é um componente só
  (`SetFullPageEditor.tsx`); evitar refatorar lógica existente que não está
  relacionada ao pedido (ex.: não trocar o padrão de sincronização manual de
  `price` por um `useEffect` reativo, mesmo que pareça mais "limpo" — fora de
  escopo).

## Decisões (conversa com o Wallax)

1. **Toggle "Publicar Set" vs "Publicar Apenas Avulsas"** — só aparece ao
   criar um anúncio novo (`!initialProduct`); ao editar um set existente,
   fica sempre em modo "Set" (editar um set já existente não tem sentido
   virar "apenas avulsas" nesta mesma tela — chamada do builder, confirmada
   como o único ponto que a conversa não cobriu).
   - **Set** (padrão): cria o produto do set com 1 unidade de cada carta
     marcada; Qtd > 1 em qualquer carta vira avulsa automática — exatamente
     como hoje. Isso já resulta em "set completo" (sem avulsa) ou "set +
     avulsas" (com avulsa) dependendo só da quantidade, sem o vendedor
     escolher isso manualmente.
   - **Apenas avulsas**: não cria produto de set. Cada carta marcada (não
     desmarcada) com Qtd ≥ 1 vira 1 anúncio avulso, com a Qtd como estoque.
     Reaproveita a mesma chamada `api.bulkCreateProducts` que já roda hoje
     pro excedente e no cadastro em lote manual (`BulkSingleModal`). Carta
     marcada sem `imageUrl` confirmada é pulada (mesma regra de hoje pro
     excedente) e contada em `skippedNoPhotoCount`.
2. **Preço por carta editável** — a coluna "Ref. Mercado" da tabela vira um
   input editável por carta (novo estado `cardPrices`, iniciado com
   `getCardReferencePrice`). O valor editado alimenta: a soma do set (quando
   a carta está inclusa e o preço do set não foi customizado manualmente), o
   preço da avulsa de excedente (modo Set) e o preço da avulsa no modo
   Apenas Avulsas — uma fonte só por carta.

## O que muda na tela (modo Apenas Avulsas)

- Somem os campos "Estoque (Sets)" e "Cartas Faltantes/Observações" (não
  existe estoque de set nem conceito de carta faltante sem set).
- O badge do cabeçalho ("✓ 100% Completo" / "⚠️ N/M cartas") vira uma
  contagem de cartas avulsas selecionadas.
- Os botões de publicar trocam o texto pra "Publicar Avulsas" /
  "Salvar e Publicar Avulsas".
- O campo "Título do Anúncio" some (cada avulsa usa o próprio nome da carta,
  não um título conjunto).

## O que fica igual

- Tudo no modo Set, exceto o preço por carta agora ser editável.
- Backend: nenhuma rota nova, nenhum schema novo.
