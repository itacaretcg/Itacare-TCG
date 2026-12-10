import { lazy, Suspense, useEffect } from 'react';
import { Route, Routes, useLocation, useParams, type Location } from 'react-router-dom';
import Scene from './components/Scene';
import CompactHeader from './components/CompactHeader';
import { useHeaderCompact } from './lib/headerPref';
import BackgroundBlobs from './components/BackgroundBlobs';
import PageTracker from './components/PageTracker';
import OpeningCurtain from './components/OpeningCurtain';
import CartDrawer from './components/CartDrawer';
import Footer from './components/Footer';
import ScrollToTopButton from './components/ScrollToTopButton';
import SocialRail from './components/SocialRail';
import RequireAuth from './components/RequireAuth';
import ChunkErrorBoundary from './components/ChunkErrorBoundary';
import AuthModal from './components/AuthModal';
import { MENU } from './lib/nav';
import Home from './pages/Home';
import Catalog from './pages/Catalog';
import GlobalSearch from './pages/GlobalSearch';
import GlobalCatalogProducts from './pages/GlobalCatalogProducts';
import GameSets from './pages/GameSets';
import SetDetail from './pages/SetDetail';
import ProductPage from './pages/ProductPage';
import ProductOffers from './pages/ProductOffers';
import SellerSignup from './pages/SellerSignup';
import SellerStorefront from './pages/SellerStorefront';
import SellersDirectory from './pages/SellersDirectory';
import Delivery from './pages/Delivery';
import Cart from './pages/Cart';
import Orders from './pages/Orders';
import OrderDetail from './pages/OrderDetail';
import Wishlist from './pages/Wishlist';
import Profile from './pages/Profile';
import Notifications from './pages/Notifications';
import About from './pages/About';
import PrivacyPolicy from './pages/PrivacyPolicy';
import TermsOfUse from './pages/TermsOfUse';
import CookiePolicy from './pages/CookiePolicy';
import Roadmap from './pages/Roadmap';
import AuctionsPage from './pages/AuctionsPage';
import AuctionDetailPage from './pages/AuctionDetailPage';

// Admin e o painel do vendedor são as duas telas mais pesadas do app (maior fonte do bundle
// único hoje) e só interessam a quem realmente abre essas rotas — carregar isso no mesmo
// bundle de qualquer visitante anônimo atrasa a primeira tela de todo mundo à toa.
const Admin = lazy(() => import('./pages/Admin'));
const SellerDashboard = lazy(() => import('./pages/SellerDashboard'));
const AuctionManagerPage = lazy(() => import('./pages/AuctionManagerPage'));

/** Precisa do :id da rota antes de montar o guard, por isso é um componente à parte. */
function OrderDetailRoute() {
  const { id = '' } = useParams();
  return (
    <RequireAuth next={`/pedido/${id}`}>
      <OrderDetail />
    </RequireAuth>
  );
}

export default function App() {
  const location = useLocation();
  const state = location.state as { backgroundLocation?: Location } | null;
  const bgLocation = state?.backgroundLocation;
  // Acessos diretos a rotas de modal (ex.: link de redefinir senha do e-mail, ou digitar /entrar):
  // em vez de o fundo renderizar o catch-all 404 "Página não encontrada", usamos a Home como fundo.
  const isAuthModal =
    ['/entrar', '/cadastro', '/esqueci-senha'].includes(location.pathname) ||
    location.pathname.startsWith('/redefinir-senha/');
  const effectiveLocation = bgLocation ?? (isAuthModal ? { ...location, pathname: '/' } : location);
  const bgKey = bgLocation ? bgLocation.pathname : (isAuthModal ? '/' : location.pathname);
  // Só pro reset de scroll abaixo: inclui a query string, senão trocar de filtro sem mudar de
  // rota (ex.: os links "Explorar" do rodapé, todos /produtos?category=X) não contava como
  // navegação nova e a página ficava onde você clicou (geralmente lá embaixo, no rodapé).
  // Exceções: /admin (?aba=) e /loja/:id (?tab=, ?q=, filtros) usam query string pra trocar
  // aba ou filtrar dentro da própria página — resetar pro topo a cada clique joga o usuário
  // de volta pro cabeçalho e obriga a rolar tudo de novo pra ver o conteúdo.
  const bgSearch = bgLocation ? bgLocation.search : location.search;
  const keepScrollOnSearch = bgKey === '/admin' || bgKey.startsWith('/loja/');
  const scrollKey = bgKey + (keepScrollOnSearch ? '' : bgSearch);

  // Rola para o topo quando a página de fundo muda — não quando só o modal abre/fecha por cima dela.
  // "auto" explícito: com o scroll suave global (styles.css), sem isso esse reset de navegação
  // passaria a animar também, o que não é o efeito pretendido aqui (deve ser instantâneo).
  // Link com "#âncora" (ex.: o "Contato" do rodapé, que é /sobre#contato): rola até o elemento
  // em vez de resetar pro topo — sem isso, esse reset sempre vencia e a âncora nunca aparecia.
  useEffect(() => {
    if (location.hash) {
      const el = document.getElementById(location.hash.slice(1));
      if (el) {
        el.scrollIntoView({ behavior: 'auto', block: 'start' });
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [scrollKey, location.hash]);

  // As páginas do menu principal (Início, Produtos, Vender, Entrega) são "páginas do header" —
  // mostram o header grande da Scene por padrão (o usuário pode reduzir, preferência lembrada
  // entre visitas). As demais (carrinho, pedido, perfil, admin...) sempre usam o compacto,
  // pensado pra conteúdo mais denso/secundário.
  const isMenuPage = MENU.some((m) => m.to === bgKey);
  const [headerCompact, setHeaderCompact] = useHeaderCompact();
  const showScene = isMenuPage && !headerCompact;
  // Busca some só onde não faz sentido: perfil (tela de conta, não de compra) e admin (painel
  // interno) — em toda outra página pública ela ajuda a continuar navegando sem voltar ao topo.
  const showSearch = bgKey !== '/perfil' && bgKey !== '/admin';

  return (
    <>
      <OpeningCurtain />
      <PageTracker />
      <BackgroundBlobs />
      {showScene ? (
        <Scene onCollapse={() => setHeaderCompact(true)} />
      ) : (
        <CompactHeader showSearch={showSearch} isMenuPage={isMenuPage} onExpand={() => setHeaderCompact(false)} />
      )}
      <main className="container page">
        {/* Com um modal aberto, esta árvore renderiza a página de onde ele foi aberto (o "fundo"). */}
        <Routes location={effectiveLocation}>
          <Route path="/" element={<Home />} />
          <Route path="/leiloes" element={<AuctionsPage />} />
          <Route path="/leiloes/:id" element={<AuctionDetailPage />} />
          <Route path="/produtos" element={<Catalog />} />
          <Route path="/busca" element={<GlobalSearch />} />
          <Route path="/busca/produtos" element={<GlobalCatalogProducts />} />
          <Route path="/colecoes" element={<GameSets />} />
          <Route path="/colecoes/:game" element={<GameSets />} />
          <Route path="/busca/colecao/:setRef" element={<SetDetail />} />
          <Route path="/produtos/ofertas/:catalogRef" element={<ProductOffers />} />
          <Route path="/produtos/:id" element={<ProductPage />} />
          <Route path="/vender" element={<RequireAuth next="/vender"><SellerSignup /></RequireAuth>} />
          <Route
            path="/vender/painel"
            element={
              <RequireAuth next="/vender/painel">
                <ChunkErrorBoundary>
                  <Suspense fallback={<p className="empty">Carregando...</p>}>
                    <SellerDashboard />
                  </Suspense>
                </ChunkErrorBoundary>
              </RequireAuth>
            }
          />
          <Route
            path="/painel/leiloes"
            element={
              <RequireAuth next="/painel/leiloes">
                <ChunkErrorBoundary>
                  <Suspense fallback={<p className="empty">Carregando painel de leilões...</p>}>
                    <AuctionManagerPage />
                  </Suspense>
                </ChunkErrorBoundary>
              </RequireAuth>
            }
          />
          <Route path="/lojas" element={<SellersDirectory />} />
          <Route path="/vendedores" element={<SellersDirectory />} />
          <Route path="/loja/:id" element={<SellerStorefront />} />
          <Route path="/entrega" element={<Delivery />} />
          <Route path="/carrinho" element={<Cart />} />
          <Route path="/pedidos" element={<RequireAuth next="/pedidos"><Orders /></RequireAuth>} />
          <Route path="/pedido/:id" element={<OrderDetailRoute />} />
          <Route path="/favoritos" element={<RequireAuth next="/favoritos"><Wishlist /></RequireAuth>} />
          <Route path="/perfil" element={<RequireAuth next="/perfil"><Profile /></RequireAuth>} />
          <Route path="/notificacoes" element={<RequireAuth next="/notificacoes"><Notifications /></RequireAuth>} />
          <Route
            path="/admin"
            element={
              <RequireAuth next="/admin">
                <ChunkErrorBoundary>
                  <Suspense fallback={<p className="empty">Carregando...</p>}>
                    <Admin />
                  </Suspense>
                </ChunkErrorBoundary>
              </RequireAuth>
            }
          />
          <Route path="/sobre" element={<About />} />
          <Route path="/privacidade" element={<PrivacyPolicy />} />
          <Route path="/termos" element={<TermsOfUse />} />
          <Route path="/cookies" element={<CookiePolicy />} />
          <Route path="/roadmap" element={<Roadmap />} />
          <Route path="*" element={<p className="empty">Página não encontrada.</p>} />
        </Routes>
      </main>
      <Footer />
      <CartDrawer />
      <SocialRail />
      <ScrollToTopButton />

      {/* Segunda árvore de rotas, sempre na localização real: só ela decide se um modal aparece por cima.
          O catch-all é só pra calar o aviso "No routes matched" do React Router em toda página que
          não é uma dessas 4 — não renderiza nada de propósito. */}
      <Routes>
        <Route path="/entrar" element={<AuthModal mode="login" />} />
        <Route path="/cadastro" element={<AuthModal mode="register" />} />
        <Route path="/esqueci-senha" element={<AuthModal mode="forgot" />} />
        <Route path="/redefinir-senha/:token" element={<AuthModal mode="reset" />} />
        <Route path="*" element={null} />
      </Routes>
    </>
  );
}
