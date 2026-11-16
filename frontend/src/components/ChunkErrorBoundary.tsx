import { Component, type ReactNode } from 'react';

/**
 * Depois de um deploy, uma aba já aberta numa versão antiga pode pedir um chunk (Admin/
 * SellerDashboard via React.lazy) que não existe mais — o import() falha e o React desmonta a
 * árvore inteira sem isso aqui. Em vez de tela branca, recarrega a página uma vez (pega a build
 * nova) e, se falhar de novo, mostra um aviso simples em vez de recarregar em loop.
 */
export default class ChunkErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    const key = 'chunk-reload-attempted';
    if (!sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, '1');
      window.location.reload();
    }
  }

  render() {
    if (this.state.failed) {
      return (
        <p className="empty">
          Essa página foi atualizada — <a href={window.location.href}>clique aqui para recarregar</a>.
        </p>
      );
    }
    return this.props.children;
  }
}
