export interface SquareCropOptions {
  zoom: number;
  offsetX: number; // -1..1 normalized pan
  offsetY: number; // -1..1 normalized pan
  outputSize?: number;
  maxBase64Bytes?: number;
}

const ALLOWED_IMAGE_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export function validateCoverImageFile(file: File): string | null {
  if (!ALLOWED_IMAGE_MIME.has(file.type.toLowerCase())) {
    return 'Select a JPG, PNG, or WebP image.';
  }
  if (file.size > 15 * 1024 * 1024) {
    return 'Image file must be under 15 MB.';
  }
  return null;
}

export function loadImageFromFile(file: File): Promise<{
  image: HTMLImageElement;
  objectUrl: string;
}> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ image: img, objectUrl });
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode the selected image file.'));
    };
    img.src = objectUrl;
  });
}

export function drawSquareCroppedImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  size: number,
  zoom: number,
  offsetX: number,
  offsetY: number
) {
  const natW = img.naturalWidth || img.width || size;
  const natH = img.naturalHeight || img.height || size;
  const baseScale = Math.max(size / natW, size / natH);
  const clampedZoom = Math.max(1, Math.min(3.5, zoom));
  const drawW = natW * baseScale * clampedZoom;
  const drawH = natH * baseScale * clampedZoom;

  const maxShiftX = Math.max(0, (drawW - size) / 2);
  const maxShiftY = Math.max(0, (drawH - size) / 2);
  const clampedX = Math.max(-1, Math.min(1, offsetX));
  const clampedY = Math.max(-1, Math.min(1, offsetY));

  const x = (size - drawW) / 2 + clampedX * maxShiftX;
  const y = (size - drawH) / 2 + clampedY * maxShiftY;

  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = '#090b10';
  ctx.fillRect(0, 0, size, size);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, x, y, drawW, drawH);
}

/**
 * Renders a crisp 1:1 square JPEG compressed to fit safely under both
 * browser localStorage budgets and Spotify's 256 KB base64 JPEG limit.
 */
export function exportSquareJpegDataUrl(
  img: HTMLImageElement,
  options: SquareCropOptions
): string {
  const targetMaxBase64Bytes = options.maxBase64Bytes ?? 210 * 1024;
  const sizes = options.outputSize ? [options.outputSize, 512, 384] : [640, 512, 384];
  const qualities = [0.9, 0.82, 0.74, 0.65, 0.56];

  for (const dim of sizes) {
    const canvas = document.createElement('canvas');
    canvas.width = dim;
    canvas.height = dim;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    drawSquareCroppedImage(
      ctx,
      img,
      dim,
      options.zoom,
      options.offsetX,
      options.offsetY
    );

    for (const q of qualities) {
      const dataUrl = canvas.toDataURL('image/jpeg', q);
      const base64Part = dataUrl.replace(/^data:image\/jpeg;base64,/i, '');
      if (base64Part.length <= targetMaxBase64Bytes) {
        return dataUrl;
      }
    }
  }

  // Final compact fallback
  const fallbackCanvas = document.createElement('canvas');
  fallbackCanvas.width = 320;
  fallbackCanvas.height = 320;
  const fallbackCtx = fallbackCanvas.getContext('2d');
  if (!fallbackCtx) {
    throw new Error('Canvas 2D context is unavailable in this browser.');
  }
  drawSquareCroppedImage(
    fallbackCtx,
    img,
    320,
    options.zoom,
    options.offsetX,
    options.offsetY
  );
  return fallbackCanvas.toDataURL('image/jpeg', 0.68);
}
