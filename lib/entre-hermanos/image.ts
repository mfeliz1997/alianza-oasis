// Optimiza una foto antes de subirla: respeta la rotación del teléfono, la reduce, la guarda como JPEG liviano
// y le quita los datos ocultos (como la ubicación GPS). Ahorra datos y carga más rápido.
const SIZE_GOAL = 350 * 1024;

export async function shrinkImage(file: Blob, max = 1600): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const encode = (longSide: number, quality: number) => {
    const scale = Math.min(1, longSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff'; // fotos con fondo transparente (PNG) no quedan negras
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return new Promise<Blob>((ok, fail) => canvas.toBlob(b => b ? ok(b) : fail(new Error('Foto no válida.')), 'image/jpeg', quality));
  };
  try {
    let blob = await encode(max, 0.82);
    if (blob.size > SIZE_GOAL) blob = await encode(Math.min(max, 1400), 0.72);
    if (blob.size > SIZE_GOAL * 1.6) blob = await encode(1200, 0.66);
    return blob;
  } finally { bitmap.close(); }
}
