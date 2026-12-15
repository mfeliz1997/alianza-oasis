'use client';

import { useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { useLanguage } from '@/components/entre-hermanos/language-provider';
import { supabase, churchId } from '@/lib/entre-hermanos/supabase';
import { shrinkImage } from '@/lib/entre-hermanos/image';
import { usePhotoCropper } from '@/components/entre-hermanos/photo-cropper';

const BUCKET = 'eh-service-photos';

/** Arrastra o elige fotos; se suben a la carpeta de la persona. Sin Supabase (demo local) no se muestra. */
export function PhotoDropzone({ photos, onChange, folder, max = 6, label = 'Arrastra tus fotos aquí', hint = 'o toca para elegirlas', remove = 'Quitar foto', cover = 'Portada', disabled }: {
  photos: string[]; onChange: (p: string[]) => void; folder?: string; max?: number; label?: string; hint?: string; remove?: string; cover?: string; disabled?: boolean;
}) {
  const [uploading, setUploading] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const { t } = useLanguage();
  const cropper = usePhotoCropper();
  if (!supabase) return null;
  const client = supabase;

  const upload = async (files: FileList | File[] | null) => {
    if (!files || disabled) return;
    const list = Array.from(files).filter(f => f.type.startsWith('image/')).slice(0, max - photos.length);
    if (!list.length) return;
    setError('');
    const owner = folder || (await client.auth.getUser()).data.user?.id;
    if (!owner) { setError('Vuelve a entrar para subir fotos.'); return; }
    setUploading(n => n + list.length);
    const added: string[] = [];
    for (const file of list) {
      try {
        const cropped = await cropper.ask(file, max === 1);
        if (!cropped) continue;
        const path = `${churchId}/${owner}/${crypto.randomUUID()}.jpg`;
        const { error: up } = await client.storage.from(BUCKET).upload(path, await shrinkImage(cropped, 1400), { contentType: 'image/jpeg', cacheControl: '31536000' });
        if (up) throw new Error('No se pudo subir una foto.');
        added.push(client.storage.from(BUCKET).getPublicUrl(path).data.publicUrl);
      } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo subir la foto.'); }
      finally { setUploading(n => n - 1); }
    }
    if (added.length) onChange([...photos, ...added].slice(0, max));
  };

  return (
    <div>
      {cropper.node}
      {!disabled && photos.length < max && (
        <div className={`dropzone${dragging ? ' over' : ''}`} onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={e => { e.preventDefault(); setDragging(false); void upload(e.dataTransfer.files); }}>
          <ImagePlus size={30} aria-hidden />
          <p><strong>{label}</strong><br />{hint} · {photos.length}/{max}</p>
          <input type="file" accept="image/*" multiple aria-label={label} onChange={e => { void upload(e.target.files); e.target.value = ''; }} />
        </div>
      )}
      {error && <p className="form-error" role="alert">{t(error)}</p>}
      {(photos.length > 0 || uploading > 0) && <div className="photo-grid">
        {photos.map((u, i) => <div className="photo-thumb" key={u}><img src={u} alt="" />{i === 0 && cover && <em>{cover}</em>}
          {!disabled && <button type="button" className="photo-x" aria-label={remove} onClick={() => onChange(photos.filter(x => x !== u))}><X size={14} /></button>}</div>)}
        {Array.from({ length: uploading }, (_, i) => <div className="photo-thumb loading" key={`l${i}`} />)}
      </div>}
    </div>
  );
}
