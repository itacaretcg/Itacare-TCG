import { Link } from 'react-router-dom';
import LegalLayout from '../components/LegalLayout';
import { CookieIcon } from '../components/Icons';

export default function CookiePolicy() {
  return (
    <LegalLayout
      icon={<CookieIcon />}
      title="Política de Cookies"
      subtitle="Quais cookies o Itacaré TCG usa e por quê."
      updated="outubro de 2026"
    >
      <h2>1. O que são cookies</h2>
      <p>
        Cookies são pequenos arquivos que um site guarda no seu navegador para lembrar informações entre visitas ou
        entre páginas, como manter você conectado à sua conta.
      </p>

      <h2>2. O cookie que usamos</h2>
      <p>
        O Itacaré TCG usa apenas <strong>um cookie, estritamente necessário</strong>, chamado{' '}
        <code>itacare_session</code>:
      </p>
      <ul>
        <li><strong>Para que serve:</strong> identificar que você está logado, mantendo sua sessão ativa entre páginas e visitas.</li>
        <li><strong>Duração:</strong> 7 dias, renovados a cada novo login.</li>
        <li><strong>Tipo:</strong> <code>httpOnly</code> — não pode ser lido por scripts no navegador, o que reduz o risco de roubo de sessão.</li>
        <li><strong>Terceiros:</strong> esse cookie é nosso. Não usamos cookies de publicidade, redes sociais ou análise de terceiros.</li>
      </ul>
      <p>
        Como esse cookie é essencial para o funcionamento do login, não existe uma opção de "recusar" só ele dentro
        do site — bloqueá-lo nas configurações do navegador significa que você não conseguirá permanecer conectado à
        sua conta.
      </p>

      <h2>3. Armazenamento local (não é cookie, mas é parecido)</h2>
      <p>
        Usamos o <strong>armazenamento local</strong> (<code>localStorage</code>) do seu navegador para guardar os
        itens do seu carrinho de compras enquanto você navega pelo site, mesmo sem estar logado. Essa informação fica
        só no seu aparelho — nunca é enviada para nossos servidores até você finalizar um pedido — e você pode apagá-la
        a qualquer momento limpando os dados do site nas configurações do navegador (o que também esvazia o carrinho).
      </p>

      <h2>4. Cookies de terceiros</h2>
      <p>
        Hoje o Itacaré TCG não carrega cookies de rastreamento, publicidade ou análise de terceiros (como Google
        Analytics ou pixels de redes sociais). Se isso mudar no futuro, esta página será atualizada antes da mudança
        entrar em vigor.
      </p>

      <h2>5. Como gerenciar cookies no seu navegador</h2>
      <p>
        Todo navegador permite ver, bloquear ou apagar cookies individualmente nas suas configurações de privacidade.
        Lembre-se: bloquear o cookie <code>itacare_session</code> impede que você permaneça logado no Itacaré TCG.
      </p>

      <h2>6. Alterações desta política</h2>
      <p>
        Podemos atualizar esta política se os cookies que usamos mudarem. A data no topo desta página sempre indica a
        versão vigente. Veja também nossa <Link to="/privacidade">Política de Privacidade</Link>.
      </p>
    </LegalLayout>
  );
}
