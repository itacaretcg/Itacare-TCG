import { Link } from 'react-router-dom';
import LegalLayout from '../components/LegalLayout';
import { ScaleIcon } from '../components/Icons';
import { useSite } from '../lib/site';

export default function TermsOfUse() {
  const site = useSite();
  return (
    <LegalLayout
      icon={<ScaleIcon />}
      title="Termos de Uso"
      subtitle="As regras de uso do Itacaré TCG para compradores e vendedores."
      updated="outubro de 2026"
    >
      <p>
        Ao criar uma conta ou usar o Itacaré TCG, você concorda com estes Termos de Uso. Leia com atenção — eles
        existem para que a experiência seja justa e segura para compradores e vendedores.
      </p>

      <h2>1. O que é o Itacaré TCG</h2>
      <p>
        Somos um marketplace que conecta compradores a vendedores independentes de cartas colecionáveis, boosters,
        boxes e acessórios em Itacaré e na costa da Bahia. Também operamos uma loja oficial própria, que vende
        produtos lacrados diretamente. Fora da loja oficial, cada vendedor é responsável pelos seus próprios anúncios,
        preços, estoque e atendimento — o Itacaré TCG atua como vitrine e ponto de encontro, não como dono dos
        produtos anunciados por terceiros.
      </p>

      <h2>2. Cadastro e conta</h2>
      <ul>
        <li>Você deve fornecer informações verdadeiras, completas e mantê-las atualizadas.</li>
        <li>Você é responsável por manter sua senha em sigilo e por tudo que acontecer na sua conta.</li>
        <li>É proibido criar contas falsas, usar a conta de outra pessoa sem autorização ou se passar por terceiros.</li>
      </ul>

      <h2>3. Regras para vendedores</h2>
      <ul>
        <li>Todo anúncio passa por aprovação antes de ficar visível no site.</li>
        <li>Você garante que os produtos anunciados existem, têm o estoque informado e correspondem à descrição, condição e fotos/ilustrações usadas.</li>
        <li>Ao receber um pedido, você se compromete a confirmá-lo, prepará-lo e entregá-lo ou disponibilizá-lo para retirada conforme combinado com o comprador.</li>
        <li>A chave Pix cadastrada na sua loja deve pertencer a você ou à sua empresa — é para ela que os pagamentos dos seus produtos são direcionados.</li>
        <li>Podemos suspender ou remover anúncios e lojas que violem estes Termos, a lei ou que recebam reclamações recorrentes e fundamentadas.</li>
      </ul>

      <h2>4. Regras para compradores</h2>
      <ul>
        <li>Confira a descrição, condição e vendedor antes de concluir a compra.</li>
        <li>Use o campo de observações para combinar detalhes relevantes de entrega ou retirada com o vendedor.</li>
        <li>Pedidos feitos geram obrigação de pagamento conforme o método escolhido na etapa de pagamento.</li>
      </ul>

      <h2>5. Pagamentos</h2>
      <p>
        Itens vendidos pela <strong>loja oficial</strong> são pagos via Mercado Pago, diretamente à plataforma.
        Itens de <strong>outros vendedores</strong> são pagos via Pix, usando a chave cadastrada por cada um deles —
        esse pagamento é feito diretamente entre comprador e vendedor. Nesses casos, o Itacaré TCG não é parte na
        transação financeira, não retém nem intermedeia o valor, e eventuais disputas sobre pagamento, entrega ou
        qualidade do produto devem ser resolvidas entre comprador e vendedor. Fazemos o possível para mediar
        conflitos reportados, mas a responsabilidade pelo cumprimento do pedido é do vendedor.
      </p>

      <h2>6. Entregas</h2>
      <p>
        As condições, prazos e valores de frete vigentes estão descritos na página de{' '}
        <Link to="/entrega">Entrega</Link>. Prazos informados são estimativas e podem variar conforme o vendedor e a
        região.
      </p>

      <h2>7. Propriedade intelectual</h2>
      <p>
        Nomes, marcas, símbolos e artes de jogos de cartas colecionáveis mencionados ou ilustrados no site pertencem
        aos seus respectivos proprietários e são usados apenas para identificar os produtos à venda. O Itacaré TCG
        não é afiliado a nenhuma editora ou fabricante de TCG.
      </p>

      <h2>8. Condutas proibidas</h2>
      <ul>
        <li>Anunciar produtos falsificados, roubados ou obtidos ilegalmente.</li>
        <li>Fraudar pagamentos, criar avaliações falsas ou manipular preços artificialmente.</li>
        <li>Usar o site para spam, coleta indevida de dados de outros usuários ou qualquer atividade ilegal.</li>
        <li>Tentar burlar, sobrecarregar ou comprometer a segurança da plataforma.</li>
      </ul>

      <h2>9. Suspensão e encerramento</h2>
      <p>
        Podemos suspender ou encerrar contas que violem estes Termos, mediante aviso sempre que possível. Você pode
        encerrar sua própria conta a qualquer momento pelo seu perfil.
      </p>

      <h2>10. Limitação de responsabilidade</h2>
      <p>
        O Itacaré TCG se esforça para manter o site disponível e confiável, mas não garante que ele estará livre de
        interrupções ou erros. Não nos responsabilizamos por perdas decorrentes de transações realizadas diretamente
        entre comprador e vendedor fora do nosso controle (como pagamentos via Pix direto), nem por produtos de
        terceiros anunciados na plataforma.
      </p>

      <h2>11. Alterações destes Termos</h2>
      <p>
        Podemos atualizar estes Termos periodicamente. A data no topo desta página indica a versão vigente. O uso
        continuado do site após uma atualização representa aceitação dos novos termos.
      </p>

      <h2>12. Lei aplicável</h2>
      <p>
        Estes Termos são regidos pelas leis brasileiras. Fica eleito o foro da comarca de Itacaré, Bahia, para
        dirimir eventuais controvérsias, salvo disposição legal em contrário.
      </p>

      <h2>13. Contato</h2>
      <p>
        Dúvidas sobre estes Termos? Fale com a gente em{' '}
        <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>.
      </p>
    </LegalLayout>
  );
}
