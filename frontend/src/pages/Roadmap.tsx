import { Link } from 'react-router-dom';
import LegalLayout from '../components/LegalLayout';
import { SparkleIcon } from '../components/Icons';

type RoadmapItem = {
  title: string;
  badge: string;
  badgeTone: 'done' | 'doing' | 'planned';
  description: string;
  impact: string;
  features: string[];
};

type RoadmapPhase = {
  phase: string;
  title: string;
  status: string;
  statusTone: 'done' | 'doing' | 'planned';
  items: RoadmapItem[];
};

const PHASES: RoadmapPhase[] = [
  {
    phase: 'Status Atual',
    title: 'Fundação do Marketplace',
    status: 'Concluído',
    statusTone: 'done',
    items: [
      {
        title: 'Marketplace Multi-Lojas',
        badge: 'Operacional',
        badgeTone: 'done',
        description: 'Vendedores independentes e loja oficial com gestão de estoque e vitrine personalizada.',
        impact: 'Permite lojistas de Itacaré e todo o Brasil venderem suas cartas na plataforma.',
        features: [
          'Painel exclusivo do vendedor (/vender/painel)',
          'Isolamento de pedidos e comissões decrescentes por volume',
          'Vitrine pública da loja (/loja/:id)',
        ],
      },
      {
        title: 'Checkout & Logística Integrada',
        badge: 'Operacional',
        badgeTone: 'done',
        description: 'Pagamentos instantâneos com Pix EMV nativo e cotação de frete automática.',
        impact: 'Taxa de conversão máxima e cálculo de frete transparente para todo o Brasil.',
        features: [
          'Mercado Pago e Pix Copia e Cola nativo',
          'Cálculo de cubagem Melhor Envio para cartas avulsas e boxes',
          'Retirada em mãos sem taxa para Itacaré e região',
        ],
      },
      {
        title: 'SEO & Indexação Técnica',
        badge: 'Indexado',
        badgeTone: 'done',
        description: 'Sitemap dinâmico SSR, Schema.org e verificação oficial no Google Search Console.',
        impact: 'Presença orgânica no Google para coleções e cartas de Pokémon TCG.',
        features: [
          'Verificação ativa no Google Search Console',
          'Sitemap.xml dinâmico atualizado a cada produto cadastrado',
          'Favicon multi-resolução e PWA para mobile',
        ],
      },
    ],
  },
  {
    phase: 'Fase 1',
    title: 'Cotação & Catálogo Nacional PT-BR',
    status: 'Concluído',
    statusTone: 'done',
    items: [
      {
        title: 'Preço Sugerido com 1 Clique',
        badge: 'Em Produção',
        badgeTone: 'done',
        description: 'Cotação em tempo real do mercado nacional brasileiro exibida diretamente nos modais de cadastro.',
        impact: 'Redução de 80% no tempo de precificação pelos lojistas e preços justos e competitivos.',
        features: [
          'Preço sugerido médio e mínimo apurado em BRL',
          'Botão interativo "✨ Preço Sugerido" que preenche o valor com 1 toque',
          'Disponível tanto no Painel do Vendedor quanto na Administração',
        ],
      },
      {
        title: 'Catálogo & Artes Oficiais em Português',
        badge: 'Em Produção',
        badgeTone: 'done',
        description: 'Priorização de nomes e imagens oficiais lançadas pela Copag no mercado brasileiro.',
        impact: 'Busca natural em português para cartas e treinadores sem exigir o nome em inglês.',
        features: [
          'Fusão inteligente de dados entre fontes nacionais e globais',
          'Resolução de nomes traduzidos e aliases PT ↔ EN',
          'Visualização nítida das cartas com zoom em alta resolução',
        ],
      },
    ],
  },
  {
    phase: 'Fase 2',
    title: 'Scanner por Câmera & Cartas Graduadas',
    status: 'Próxima Fase',
    statusTone: 'doing',
    items: [
      {
        title: 'Scanner de Cartas por Foto / Câmera',
        badge: 'Em Desenvolvimento',
        badgeTone: 'doing',
        description: 'Visão computacional integrada à câmera do celular ou webcam do lojista.',
        impact: 'Cadastro de centenas de cartas em poucos minutos apenas apontando a câmera.',
        features: [
          'Enquadramento guiado (proporção 63 × 88) com detecção de borda',
          'OCR para reconhecimento instantâneo do código e número do colecionador',
          'Preenchimento automático de jogo, coleção, raridade e arte oficial',
        ],
      },
      {
        title: 'Suporte a Cartas Graduadas (Slabs)',
        badge: 'Planejado',
        badgeTone: 'planned',
        description: 'Campos dedicados e selos visuais para cartas autenticadas por certificadoras internacionais.',
        impact: 'Atrai colecionadores de alto valor (high-end) que negociam apenas peças certificadas.',
        features: [
          'Suporte a certificadoras: PSA, BGS (Beckett), CGC e TAG',
          'Filtros por nota numérica (Grade 1 a 10) e subtipos (Gem Mint, Pristine, Auto)',
          'Destaque com badge de autenticidade no grid do marketplace',
        ],
      },
    ],
  },
  {
    phase: 'Fase 3',
    title: 'Liquidez & Mercado Avançado',
    status: 'Planejado',
    statusTone: 'planned',
    items: [
      {
        title: 'Sistema "Quero Comprar" (Bids)',
        badge: 'Planejado',
        badgeTone: 'planned',
        description: 'Livro de desejos onde o comprador registra a intenção e o valor que está disposto a pagar.',
        impact: 'Gera liquidez instantânea: o vendedor com a carta em estoque aceita a oferta com 1 clique.',
        features: [
          'Lances abertos de compradores vinculados à carta oficial',
          'Notificação automática para lojistas com estoque compatível',
          'Aceite com 1 clique gerando pedido e checkout imediato',
        ],
      },
      {
        title: 'Histórico & Gráfico de Tendência de Preço',
        badge: 'Planejado',
        badgeTone: 'planned',
        description: 'Gráfico interativo com a oscilação de preços de cada carta nos últimos 30 e 90 dias.',
        impact: 'Transparência total para colecionadores e investidores acompanharem valorizações.',
        features: [
          'Curva de preço médio de vendas reais na plataforma e no mercado',
          'Indicador de valorização / desvalorização percentual recente',
          'Alerta de preço mínimo configurável pelo colecionador',
        ],
      },
    ],
  },
];

export default function Roadmap() {
  return (
    <LegalLayout
      icon={<SparkleIcon />}
      title="Roadmap do Produto"
      subtitle="O plano de evolução técnica e estratégica do Itacaré TCG."
      updated="novembro de 2026"
    >
      <div className="roadmap-page">
        <p className="roadmap-lead">
          Acompanhe aqui o desenvolvimento contínuo do marketplace. Todas as funcionalidades são
          planejadas para tornar a compra e venda de cartas colecionáveis a mais rápida, justa e
          segura do Brasil.
        </p>

        <div className="roadmap-phases">
          {PHASES.map((p) => (
            <section key={p.phase} className="roadmap-phase-card">
              <header className="roadmap-phase-header">
                <div>
                  <span className="roadmap-phase-tag">{p.phase}</span>
                  <h3 className="roadmap-phase-title">{p.title}</h3>
                </div>
                <span className={`roadmap-status-pill tone-${p.statusTone}`}>
                  {p.statusTone === 'done' && '✓ '}
                  {p.statusTone === 'doing' && '⚡ '}
                  {p.statusTone === 'planned' && '⏳ '}
                  {p.status}
                </span>
              </header>

              <div className="roadmap-items-grid">
                {p.items.map((item) => (
                  <article key={item.title} className="roadmap-item-card">
                    <div className="roadmap-item-top">
                      <h4 className="roadmap-item-title">{item.title}</h4>
                      <span className={`roadmap-item-badge tone-${item.badgeTone}`}>
                        {item.badge}
                      </span>
                    </div>
                    <p className="roadmap-item-desc">{item.description}</p>
                    <p className="roadmap-item-impact">
                      <strong>Impacto:</strong> {item.impact}
                    </p>
                    <ul className="roadmap-item-features">
                      {item.features.map((f) => (
                        <li key={f}>{f}</li>
                      ))}
                    </ul>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>

        <div className="roadmap-cta">
          <h3>Tem uma sugestão de recurso?</h3>
          <p>
            Construímos o marketplace junto com nossa comunidade de colecionadores e lojistas.
            Envie sua ideia pelo <Link to="/sobre#contato">nosso canal de contato</Link> ou chame no WhatsApp.
          </p>
        </div>
      </div>
    </LegalLayout>
  );
}
