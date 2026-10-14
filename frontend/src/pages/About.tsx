import { Link } from 'react-router-dom';
import LegalLayout from '../components/LegalLayout';
import { HandshakeIcon, WhatsAppIcon } from '../components/Icons';
import { useSite } from '../lib/site';
import { waLink } from '../lib/whatsapp';

export default function About() {
  const site = useSite();
  return (
    <LegalLayout
      icon={<HandshakeIcon />}
      title="Sobre o Itacaré TCG"
      subtitle="Quem somos e como falar com a gente."
      updated="outubro de 2026"
    >
      <h2>Quem somos</h2>
      <p>
        O Itacaré TCG nasceu em Itacaré, na Bahia, para resolver um problema simples: não havia um
        jeito fácil de comprar e vender cartas Pokémon TCG na região. Criamos um marketplace que
        conecta colecionadores locais a vendedores independentes — cada um com sua própria loja,
        seus próprios preços e seu próprio estilo — além de operar nossa própria loja oficial de
        produtos lacrados.
      </p>

      <h2>Como funciona</h2>
      <p>
        Qualquer pessoa pode abrir uma loja e anunciar suas cartas, boosters, boxes e acessórios —
        todo anúncio passa por uma aprovação antes de ficar visível. Compradores encontram tudo num
        <Link to="/produtos"> catálogo único</Link>, com entrega rápida em Itacaré e em toda a costa
        da Bahia.
      </p>

      <h2>Nossa missão</h2>
      <p>
        Acreditamos que montar uma coleção ou fechar aquele negócio raro não devia depender de
        grupos de WhatsApp ou viagem até a capital. Queremos ser o ponto de encontro confiável da
        comunidade de TCG na nossa região — simples para quem compra, justo para quem vende.
      </p>

      <h2 id="contato">Fale conosco</h2>
      <p>Dúvidas, sugestões ou algum problema? Respondemos o mais rápido possível.</p>
      <p>Escreva para <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a></p>
      {site.contactWhatsapp && (
        <>
          <p>Prefere falar pelo WhatsApp? Chama a gente por aqui:</p>
        <p>
          <a className="whatsapp-link" href={waLink(site.contactWhatsapp)} target="_blank" rel="noreferrer" aria-label={`WhatsApp: ${site.contactWhatsapp}`} title={`WhatsApp: ${site.contactWhatsapp}`}>
            <WhatsAppIcon />
          </a>
        </p>
        </>
      )}
    </LegalLayout>
  );
}
