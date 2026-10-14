/**
 * Manchas de cor desfocadas, fixas atrás de todo o conteúdo — tiram o "fundo bege liso e morto"
 * das páginas sem concorrer com os cards (eles são opaços por cima). Mesma paleta do resto do
 * site (azul, turquesa, dourado), só que bem sutil e parada (sem animação, leve pra renderizar).
 */
export default function BackgroundBlobs() {
  return (
    <div className="bg-blobs" aria-hidden>
      <span className="bg-blob b1" />
      <span className="bg-blob b2" />
      <span className="bg-blob b3" />
    </div>
  );
}
