import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import AdminAuctionsSection from '../components/AdminAuctionsSection';
import SellerAuctionsSection from '../components/SellerAuctionsSection';

export default function AuctionManagerPage() {
  const { user } = useAuth();

  const isQualified = Boolean(user?.role === 'admin' || user?.isAuctioneer);
  const productCount = user?.sellerProductCount || 0;
  const targetCount = 25;
  const progressPercent = Math.min(100, Math.round((productCount / targetCount) * 100));

  if (!isQualified) {
    return (
      <div className="container auction-mgr-page auction-mgr-locked-wrap" style={{ maxWidth: 800, margin: '40px auto', padding: '0 20px' }}>
        <div
          className="panel auction-mgr-locked"
          style={{
            background: 'var(--panel-bg, #ffffff)',
            borderRadius: 16,
            padding: '36px 28px',
            boxShadow: '0 8px 30px rgba(0,0,0,0.06)',
            textAlign: 'center',
            border: '1px solid rgba(0,0,0,0.06)',
          }}
        >
          <div style={{ fontSize: '3rem', marginBottom: 12 }}>🔨</div>
          <h2 style={{ fontSize: '1.75rem', fontWeight: 800, marginBottom: 8, color: 'var(--text-color, #1e293b)' }}>
            Torne-se um Leiloeiro Oficial
          </h2>
          <p
            style={{
              fontSize: '1rem',
              color: 'var(--text-muted, #64748b)',
              maxWidth: 580,
              margin: '0 auto 24px',
              lineHeight: 1.6,
            }}
          >
            Para garantir a confiabilidade, estoque ativo e reputação dos lotes disputados na plataforma,
            apenas lojistas com pelo menos <strong>25 produtos ativos cadastrados</strong> na sua loja têm acesso ao
            Painel de Leilões e Spoilers.
          </p>

          <div
            style={{
              background: 'var(--bg-subtle, #f8fafc)',
              borderRadius: 12,
              padding: '20px',
              maxWidth: 480,
              margin: '0 auto 28px',
              border: '1px solid var(--border-color, #e2e8f0)',
              textAlign: 'left',
            }}
          >
            <div className="auction-mgr-progress-head" style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, fontWeight: 700, fontSize: '0.9rem' }}>
              <span>Progresso para Desbloqueio</span>
              <span>
                {productCount} / {targetCount} produtos
              </span>
            </div>
            <div
              style={{
                background: '#e2e8f0',
                borderRadius: 999,
                height: 12,
                overflow: 'hidden',
                position: 'relative',
              }}
            >
              <div
                style={{
                  background: 'linear-gradient(90deg, #3b82f6 0%, #10b981 100%)',
                  height: '100%',
                  width: `${progressPercent}%`,
                  transition: 'width 0.4s ease',
                  borderRadius: 999,
                }}
              />
            </div>
            <p style={{ margin: '10px 0 0', fontSize: '0.8rem', color: '#64748b' }}>
              {targetCount - productCount > 0
                ? `Faltam apenas ${targetCount - productCount} produto(s) ativo(s) para habilitar o seu painel de leiloeiro!`
                : 'Meta atingida! Atualize a página se o acesso ainda não tiver liberado.'}
            </p>
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              maxWidth: 480,
              margin: '0 auto 28px',
              textAlign: 'left',
              fontSize: '0.875rem',
              color: '#475569',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span>⚡</span>
              <span><strong>Taxa de 5%:</strong> Menor comissão do mercado TCG (apenas 5% sobre os lotes arrematados).</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span>🔥</span>
              <span><strong>Spoilers Antecipados:</strong> Anuncie cartas raras antes do leilão para gerar engajamento.</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span>🛡️</span>
              <span><strong>Sentinela Anti-Calote:</strong> Se o vencedor não pagar em 24h, o lote vai automaticamente para o 2º colocado.</span>
            </div>
          </div>

          <Link
            to="/vender/painel"
            className="btn btn-primary auction-mgr-cta"
            style={{
              padding: '12px 28px',
              fontSize: '1rem',
              fontWeight: 700,
              borderRadius: 10,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <span>🛍️</span> Ir para Minha Loja & Cadastrar Produtos
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="container auction-mgr-page" style={{ maxWidth: 1280, margin: '24px auto', padding: '0 16px' }}>
      <header
        className="auction-mgr-header"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
          marginBottom: 20,
          paddingBottom: 16,
          borderBottom: '1px solid var(--border-color, #e2e8f0)',
        }}
      >
        <div className="auction-mgr-header-copy">
          <h1 style={{ fontSize: '1.75rem', fontWeight: 800, margin: 0, color: 'var(--text-color, #1e293b)' }}>
            🔨 {user?.role === 'admin' ? 'Painel Geral de Leilões & Spoilers' : 'Meu Painel de Leiloeiro Oficial'}
          </h1>
          <p style={{ margin: '4px 0 0', color: 'var(--text-muted, #64748b)', fontSize: '0.9rem' }}>
            {user?.role === 'admin'
              ? 'Visão administrativa geral de todos os lotes, spoilers e lances da plataforma.'
              : 'Gerencie exclusivamente os lotes e spoilers da sua loja (taxa de 5% sobre lotes arrematados).'}
          </p>
        </div>
        <div className="auction-mgr-header-actions" style={{ display: 'flex', gap: 10 }}>
          <Link to="/leiloes" className="btn btn-outline" style={{ borderRadius: 8, fontSize: '0.875rem' }}>
            Ver Catálogo de Leilões
          </Link>
        </div>
      </header>

      {user?.role === 'admin' ? <AdminAuctionsSection /> : <SellerAuctionsSection />}
    </div>
  );
}
