/**
 * Réduit une photo avant l'envoi (D33) : 512 px au plus sur le grand côté, en JPEG.
 * Une photo de téléphone de plusieurs Mo devient une image de quelques dizaines de Ko.
 * Si le navigateur ne sait pas la réduire, la photo d'origine est renvoyée telle quelle.
 */
export async function downscaleImage(
  file: File,
  maxSide = 512,
  quality = 0.85,
  /** Logo : PNG avec sa transparence, au lieu d'un JPEG sur fond blanc (D40). */
  keepTransparency = false,
): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const ratio = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const width = Math.round(bitmap.width * ratio);
    const height = Math.round(bitmap.height * ratio);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return file;
    // Fond blanc : une image PNG transparente ne devient pas noire en JPEG
    if (!keepTransparency) {
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, width, height);
    }
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, keepTransparency ? 'image/png' : 'image/jpeg', quality),
    );
    return blob ?? file;
  } catch {
    return file;
  }
}

/** Contenu base64 (sans le préfixe « data:… ») d'une image. */
export function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
