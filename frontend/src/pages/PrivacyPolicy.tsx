import { Link } from 'react-router-dom';
import LegalLayout from '../components/LegalLayout';
import { ShieldIcon } from '../components/Icons';
import { useSite } from '../lib/site';

export default function PrivacyPolicy() {
  const site = useSite();
  return (
    <LegalLayout
      icon={<ShieldIcon />}
      title="Política de Privacidade"
      subtitle="Como coletamos, usamos e protegemos seus dados no Itacaré TCG."
      updated="outubro de 2026"
    >
      <p>
        Esta política explica, em linguagem simples, quais dados o Itacaré TCG coleta, para que servem e quais
        direitos você tem sobre eles, em conformidade com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018 — LGPD).
      </p>

      <h2>1. Quem somos</h2>
      <p>
        O Itacaré TCG é um marketplace que conecta compradores a vendedores independentes de cartas, boosters, boxes e
        acessórios de TCG em Itacaré e na costa da Bahia, além de operar sua própria loja oficial de produtos lacrados.
      </p>

      <h2>2. Quais dados coletamos</h2>
      <ul>
        <li><strong>Conta:</strong> nome, apelido, e-mail, senha (armazenada só como hash, nunca em texto puro), telefone, data de nascimento, cidade, bio e foto de perfil, quando você preenche esses campos.</li>
        <li><strong>Documentos:</strong> CPF (pessoa física) ou CNPJ e razão social (pessoa jurídica), usados para identificar quem compra ou vende em pagamentos com cartão.</li>
        <li><strong>Endereço:</strong> rua, número, complemento, bairro, cidade/UF e CEP, quando você os informa no seu perfil.</li>
        <li><strong>Loja (vendedores):</strong> nome da loja, cidade, descrição e chave Pix cadastrada para receber pelos seus produtos.</li>
        <li><strong>Pedidos:</strong> itens comprados, valores, endereço/região de entrega e observações que você escrever para o vendedor.</li>
        <li><strong>Uso do site:</strong> um cookie técnico de sessão (ver nossa <Link to="/cookies">Política de Cookies</Link>) e os itens do seu carrinho, guardados no seu próprio navegador.</li>
      </ul>

      <h2>3. Para que usamos seus dados</h2>
      <ul>
        <li>Criar e manter sua conta, autenticar login e manter você conectado com segurança.</li>
        <li>Processar pedidos, calcular frete e repassar as informações necessárias ao vendedor para que ele consiga entregar ou combinar a retirada.</li>
        <li>Enviar e-mails transacionais (confirmação de pedido, nova venda, recuperação de senha, status de anúncios).</li>
        <li>Gerar notificações dentro do site sobre pedidos, vendas e aprovações de anúncios.</li>
        <li>Prevenir fraudes e cumprir obrigações legais.</li>
      </ul>

      <h2>4. Com quem compartilhamos dados</h2>
      <p>Não vendemos seus dados. Compartilhamos apenas o necessário para o funcionamento do serviço:</p>
      <ul>
        <li><strong>Vendedor do pedido:</strong> recebe seu nome, itens comprados e dados de entrega/retirada para cumprir a venda.</li>
        <li><strong>Mercado Pago:</strong> processa os pagamentos feitos à loja oficial (Checkout Pro). Dados de cartão são tratados diretamente pelo Mercado Pago — nós não os armazenamos.</li>
        <li><strong>Cloudinary:</strong> hospeda imagens do site (como a logo usada nos e-mails).</li>
        <li><strong>Brevo:</strong> plataforma usada para o envio dos e-mails transacionais mencionados acima.</li>
      </ul>

      <h2>5. Pagamentos</h2>
      <p>
        Itens da <strong>loja oficial</strong> são pagos via Mercado Pago e o valor é recebido diretamente pela
        plataforma. Itens de <strong>outros vendedores</strong> são pagos via Pix, usando a chave cadastrada por cada
        vendedor — esse pagamento acontece diretamente entre você e o vendedor, sem que o dinheiro passe pela
        plataforma em nenhum momento.
      </p>

      <h2>6. Cookies e armazenamento local</h2>
      <p>
        Usamos um único cookie, essencial para manter sua sessão de login, e o armazenamento local do seu navegador
        para guardar o carrinho de compras. Detalhes completos na <Link to="/cookies">Política de Cookies</Link>.
      </p>

      <h2>7. Por quanto tempo guardamos seus dados</h2>
      <p>
        Mantemos os dados da sua conta enquanto ela existir. Pedidos e registros de venda são mantidos mesmo após o
        encerramento da conta pelo tempo exigido para fins fiscais, contábeis e de defesa em eventuais disputas.
      </p>

      <h2>8. Seus direitos</h2>
      <p>De acordo com a LGPD, você pode, a qualquer momento:</p>
      <ul>
        <li>Confirmar se tratamos algum dado seu e acessá-lo;</li>
        <li>Corrigir dados incompletos, inexatos ou desatualizados (direto no seu <Link to="/perfil">perfil</Link>);</li>
        <li>Solicitar a anonimização, o bloqueio ou a eliminação de dados desnecessários ou tratados em desconformidade com a lei;</li>
        <li>Solicitar a portabilidade dos seus dados a outro fornecedor;</li>
        <li>Revogar seu consentimento e excluir sua conta (disponível no seu perfil);</li>
        <li>Obter informações sobre com quem compartilhamos seus dados.</li>
      </ul>

      <h2>9. Segurança</h2>
      <p>
        Senhas nunca são armazenadas em texto puro — só um hash criptográfico. A sessão de login usa um cookie
        protegido (<code>httpOnly</code>), inacessível a scripts no navegador. Trocar de senha encerra automaticamente
        suas sessões em outros dispositivos.
      </p>

      <h2>10. Menores de idade</h2>
      <p>
        O Itacaré TCG não é direcionado a menores de 18 anos sem a assistência de um responsável legal. Se você
        acredita que uma conta foi criada por uma criança sem consentimento, entre em contato conosco para removê-la.
      </p>

      <h2>11. Alterações desta política</h2>
      <p>
        Podemos atualizar esta política periodicamente. A data no topo desta página sempre indica a versão vigente.
        Mudanças relevantes serão comunicadas por e-mail ou aviso no site.
      </p>

      <h2>12. Contato</h2>
      <p>
        Dúvidas sobre esta política ou sobre seus dados? Fale com a gente em{' '}
        <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>.
      </p>
    </LegalLayout>
  );
}
