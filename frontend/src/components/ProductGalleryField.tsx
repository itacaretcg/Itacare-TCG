import { useState, type ChangeEvent } from 'react';
import { api, ApiError, thumbUrl } from '../lib/api';
import { CloseIcon, PlusIcon } from './Icons';

export const MAX_GALLERY_PHOTOS = 5; // espelha o limite do backend (index.ts) — + capa = 6 fotos

/** Fotos extras do anúncio (verso, detalhes, lacre...). A capa continua no campo de imagem
 * principal do formulário; aqui só entram as adicionais. */
export default function ProductGalleryField({
  gallery,
  onChange,
}: {
  gallery: string[];
  /** Recebe um updater (não o array pronto): o envio é assíncrono e o usuário pode remover uma foto no meio dele. */
  onChange: (update: (prev: string[]) => string[]) => void;
}) {
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState('');
  const left = MAX_GALLERY_PHOTOS - gallery.length;

  const addFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!files.length) return;
    setError('');
    const batch = files.slice(0, left);
    if (files.length > left) setError(`Só cabem mais ${left} foto${left === 1 ? '' : 's'} — as excedentes foram ignoradas.`);
    setUploading(batch.length);
    const added: string[] = [];
    // Em sequência (não em paralelo) pra não estourar o limite de envios do servidor de uma vez.
    for (const file of batch) {
      try {
        const { url } = await api.uploadImage(file);
        added.push(url);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Não foi possível enviar uma das fotos.');
      }
      setUploading((n) => n - 1);
    }
    if (added.length) onChange((prev) => [...prev, ...added].slice(0, MAX_GALLERY_PHOTOS));
  };

  const remove = (i: number) => onChange((prev) => prev.filter((_, idx) => idx !== i));

  return (
    <div className="admin-field wide gallery-field">
      <span>
        Fotos extras <small className="gallery-count">{gallery.length}/{MAX_GALLERY_PHOTOS}</small>
      </span>
      <p className="gallery-hint">Verso, detalhes, lacre ou defeitos. Aparecem na página do produto, depois da imagem principal.</p>
      <div className="gallery-grid">
        {gallery.map((url, i) => (
          <div className="gallery-item" key={url + i}>
            <img src={thumbUrl(url)} alt={`Foto extra ${i + 1}`} loading="lazy" />
            <button type="button" className="gallery-remove" onClick={() => remove(i)} aria-label={`Remover foto extra ${i + 1}`} title="Remover">
              <CloseIcon />
            </button>
          </div>
        ))}
        {Array.from({ length: uploading }).map((_, i) => (
          <div className="gallery-item gallery-skeleton" key={`up-${i}`} aria-label="Enviando foto" />
        ))}
        {left > 0 && uploading === 0 && (
          <label className="gallery-add">
            <PlusIcon />
            <span>Adicionar</span>
            <input type="file" accept="image/*" multiple hidden onChange={addFiles} />
          </label>
        )}
      </div>
      {error && <p className="error gallery-error">{error}</p>}
    </div>
  );
}
