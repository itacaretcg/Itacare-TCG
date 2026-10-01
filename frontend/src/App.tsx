import { useEffect } from 'react';
import { Route, Routes, useLocation, useParams, type Location } from 'react-router-dom';
import Scene from './components/Scene';
import CompactHeader from './components/CompactHeader';
import Footer from './components/Footer';
import RequireAuth from './components/RequireAuth';
import AuthModal from './components/AuthModal';
import Home from './pages/Home';
import Catalog from './pages/Catalog';
import ProductPage from './pages/ProductPage';
import SellerSignup from './pages/SellerSignup';
import SellerDashboard from './pages/SellerDashboard';
import SellerStorefront from './pages/SellerStorefront';
import Delivery from './pages/Delivery';
import Cart from './pages/Cart';
import Orders from './pages/Orders';
import OrderDetail from './pages/OrderDetail';
import Wishlist from './pages/Wishlist';
import Admin from './pages/Admin';
import Profile from './pages/Profile';
import Notifications from './pages/Notifications';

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
  const bgKey = bgLocation ? bgLocation.pathname : location.pathname;

  // Rola para o topo quando a página de fundo muda — não quando só o modal abre/fecha por cima dela.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [bgKey]);

  return (
    <>
      {bgKey === '/' ? <Scene /> : <CompactHeader />}
      <main className="container page">
        {/* Com um modal aberto, esta árvore renderiza a página de onde ele foi aberto (o "fundo"). */}
        <Routes location={bgLocation ?? location}>
          <Route path="/" element={<Home />} />
          <Route path="/produtos" element={<Catalog />} />
          <Route path="/produtos/:id" element={<ProductPage />} />
          <Route path="/vender" element={<RequireAuth next="/vender"><SellerSignup /></RequireAuth>} />
          <Route path="/vender/painel" element={<RequireAuth next="/vender/painel"><SellerDashboard /></RequireAuth>} />
          <Route path="/loja/:id" element={<SellerStorefront />} />
          <Route path="/entrega" element={<Delivery />} />
          <Route path="/carrinho" element={<Cart />} />
          <Route path="/pedidos" element={<RequireAuth next="/pedidos"><Orders /></RequireAuth>} />
          <Route path="/pedido/:id" element={<OrderDetailRoute />} />
          <Route path="/favoritos" element={<RequireAuth next="/favoritos"><Wishlist /></RequireAuth>} />
          <Route path="/perfil" element={<RequireAuth next="/perfil"><Profile /></RequireAuth>} />
          <Route path="/notificacoes" element={<RequireAuth next="/notificacoes"><Notifications /></RequireAuth>} />
          <Route path="/admin" element={<RequireAuth next="/admin"><Admin /></RequireAuth>} />
          <Route path="*" element={<p className="empty">Página não encontrada.</p>} />
        </Routes>
      </main>
      <Footer />

      {/* Segunda árvore de rotas, sempre na localização real: só ela decide se um modal aparece por cima. */}
      <Routes>
        <Route path="/entrar" element={<AuthModal mode="login" />} />
        <Route path="/cadastro" element={<AuthModal mode="register" />} />
        <Route path="/esqueci-senha" element={<AuthModal mode="forgot" />} />
        <Route path="/redefinir-senha/:token" element={<AuthModal mode="reset" />} />
      </Routes>
    </>
  );
}
