'use client';

import { useId, useRef, useState } from 'react';
import { uploadPhoto } from '@/actions/staff-rental';

/** Makes a photo smaller on the phone. This also removes hidden details such as the location. */
async function shrink(file: File, longest: number): Promise<Blob> {
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, longest / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const paper = canvas.getContext('2d')!;
  paper.fillStyle = '#ffffff';
  paper.fillRect(0, 0, canvas.width, canvas.height);
  paper.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  for (const quality of [0.88, 0.75, 0.6]) {
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', quality));
    if (blob && blob.size < 4_000_000) return blob; // Vercel refuses more than 4.5 MB.
  }
  throw new Error('Still too large');
}

type Photo = { path: string; preview: string };

/** Takes or chooses photos. Each one is saved straight away, and the form sends only their names. */
export function PhotoPicker({ name, kind, id, label, hint, max = 20 }: {
  name: string; kind: 'document' | 'condition' | 'car'; id: string; label: string; hint?: string; max?: number;
}) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [left, setLeft] = useState(0);
  const [problem, setProblem] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const field = useId();

  async function add(files: File[]) {
    if (!files.length) return;
    setProblem(files.length + photos.length > max ? `You can add ${max} at most.` : '');
    const chosen = files.slice(0, max - photos.length);
    // Stops the form from being sent before every photo is saved.
    input.current?.setCustomValidity('Wait until the photos are saved.');
    for (const [index, file] of chosen.entries()) {
      setLeft(chosen.length - index);
      try {
        const photo = await shrink(file, kind === 'car' ? 2560 : 2000);
        const form = new FormData();
        form.set('kind', kind);
        form.set('id', id);
        form.set('photo', photo, 'photo.jpg');
        const answer = await uploadPhoto(form);
        if ('problem' in answer) setProblem(answer.problem);
        else setPhotos((now) => [...now, { path: answer.path, preview: URL.createObjectURL(photo) }]);
      } catch {
        setProblem('One photo could not be saved. Check your connection, or try a different photo.');
      }
    }
    setLeft(0);
    input.current?.setCustomValidity('');
  }

  return (
    <div>
      <p className="font-semibold" id={`${field}-label`}>{label}</p>
      {hint && <p id={`${field}-hint`} className="text-[15px] text-soft">{hint}</p>}
      {photos.length > 0 && (
        <ul className="mt-2 grid grid-cols-3 gap-2">
          {photos.map((photo, index) => (
            <li key={photo.path}>
              <input type="hidden" name={name} value={photo.path} />
              {/* eslint-disable-next-line @next/next/no-img-element -- a preview that only exists on this phone */}
              <img src={photo.preview} alt={`Photo ${index + 1}`} className="aspect-square w-full rounded-2xl object-cover" />
              <button type="button" aria-label={`Remove photo ${index + 1}`} className="min-h-11 w-full cursor-pointer underline underline-offset-4"
                onClick={() => { URL.revokeObjectURL(photo.preview); setPhotos(photos.filter((other) => other !== photo)); }}>Remove</button>
            </li>
          ))}
        </ul>
      )}
      {photos.length < max && (
        <label className={`glass relative mt-2 flex min-h-12 cursor-pointer items-center justify-center rounded-3xl px-5 text-center font-semibold has-focus-visible:outline-3 has-focus-visible:outline-offset-3 ${left ? 'opacity-70' : ''}`}>
          {left ? `Saving, ${left} left` : photos.length ? 'Add more photos' : max === 1 ? 'Add a photo' : 'Add photos'}
          <input ref={input} type="file" accept="image/*" multiple={max > 1} aria-labelledby={`${field}-label`} aria-describedby={hint && `${field}-hint`}
            className="absolute inset-0 cursor-pointer opacity-0" onClick={(event) => { if (left) event.preventDefault(); }}
            onChange={(event) => { const files = [...event.target.files ?? []]; event.target.value = ''; void add(files); }} />
        </label>
      )}
      <p role="status" className={problem ? 'mt-1.5 font-semibold text-problem' : 'sr-only'}>{problem || (left ? 'Saving photos' : photos.length ? `${photos.length} saved` : '')}</p>
    </div>
  );
}
