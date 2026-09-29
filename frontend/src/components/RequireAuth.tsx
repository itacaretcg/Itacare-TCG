import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';

/**
 * Protege uma página inteira. Sem sessão, manda para o modal de login com `next` de volta
 * para cá — sem `backgroundLocation`, de propósito: a página protegida nunca chegou a ser
 * vista pelo visitante, então não faz sentido "revelar" ela atrás do modal.
 */
export default function RequireAuth({ children, next }: { children: ReactNode; next: string }) {
  const { user, loading } = useAuth();
  if (loading) return <p className="empty">Carregando...</p>;
  if (!user) return <Navigate to={`/entrar?next=${encodeURIComponent(next)}`} replace />;
  return <>{children}</>;
}
