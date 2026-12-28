export interface MonochromeRasterResult {
  bytes: Uint8Array;
  previewRgba: Uint8ClampedArray;
  widthDots: number;
  heightDots: number;
}

export interface EncodedThermalLogo {
  logoRasterBase64: string;
  logoAnchoDots: number;
  logoAltoDots: number;
  previewDataUrl: string;
}

export interface EncodeThermalLogoOptions {
  maxWidthDots?: number;
  maxHeightDots?: number;
  threshold?: number;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array | null {
  try {
    const clean = base64.replace(/\s+/g, '');
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

/**
 * Convierte un buffer RGBA a bitmap monocromático 1-bit empaquetado MSB-first
 * compatible con ESC/POS GS v 0 (1 = punto negro, 0 = papel blanco).
 * Mezcla transparencia sobre fondo blanco y aplica dithering Floyd-Steinberg.
 */
export function rgbaToMonochromeRaster(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  threshold = 160
): MonochromeRasterResult {
  if (!Number.isInteger(width) || width < 8 || width % 8 !== 0) {
    throw new Error('El ancho del logo debe ser un entero múltiplo de 8 (>= 8 dots).');
  }
  if (!Number.isInteger(height) || height < 1) {
    throw new Error('El alto del logo debe ser un entero >= 1 dot.');
  }
  if (rgba.length !== width * height * 4) {
    throw new Error('El tamaño del buffer RGBA no coincide con ancho y alto.');
  }

  const gray = new Float32Array(width * height);
  for (let i = 0; i < width * height; i += 1) {
    const offset = i * 4;
    const alpha = (rgba[offset + 3] ?? 255) / 255;
    const r = rgba[offset]! * alpha + 255 * (1 - alpha);
    const g = rgba[offset + 1]! * alpha + 255 * (1 - alpha);
    const b = rgba[offset + 2]! * alpha + 255 * (1 - alpha);
    gray[i] = 0.299 * r + 0.587 * g + 0.114 * b;
  }

  const bytesPerRow = width / 8;
  const bytes = new Uint8Array(bytesPerRow * height);
  const previewRgba = new Uint8ClampedArray(width * height * 4);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = y * width + x;
      const oldPixel = gray[idx]!;
      const isBlack = oldPixel < threshold;
      const newPixel = isBlack ? 0 : 255;
      const err = oldPixel - newPixel;

      if (x + 1 < width) {
        gray[idx + 1] = gray[idx + 1]! + (err * 7) / 16;
      }
      if (y + 1 < height) {
        if (x > 0) {
          gray[idx + width - 1] = gray[idx + width - 1]! + (err * 3) / 16;
        }
        gray[idx + width] = gray[idx + width]! + (err * 5) / 16;
        if (x + 1 < width) {
          gray[idx + width + 1] = gray[idx + width + 1]! + (err * 1) / 16;
        }
      }

      if (isBlack) {
        const byteIndex = y * bytesPerRow + (x >> 3);
        bytes[byteIndex] = bytes[byteIndex]! | (0x80 >> (x & 7));
      }

      const pOffset = idx * 4;
      previewRgba[pOffset] = newPixel;
      previewRgba[pOffset + 1] = newPixel;
      previewRgba[pOffset + 2] = newPixel;
      previewRgba[pOffset + 3] = 255;
    }
  }

  return {
    bytes,
    previewRgba,
    widthDots: width,
    heightDots: height,
  };
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('No se pudo leer el archivo de imagen seleccionado.'));
    };
    img.src = objectUrl;
  });
}

export async function encodeImageFileToThermalLogo(
  file: File,
  options: EncodeThermalLogoOptions = {}
): Promise<EncodedThermalLogo> {
  const maxWidthDots = Math.min(576, Math.max(8, options.maxWidthDots ?? 384));
  const maxHeightDots = Math.min(576, Math.max(1, options.maxHeightDots ?? 240));
  const threshold = options.threshold ?? 160;

  const img = await loadImageFromFile(file);
  const scale = Math.min(maxWidthDots / img.width, maxHeightDots / img.height, 1);

  const scaledW = Math.max(8, Math.round(img.width * scale));
  const targetWidth = Math.min(576, Math.max(8, Math.ceil(scaledW / 8) * 8));
  const targetHeight = Math.min(576, Math.max(1, Math.round(img.height * scale)));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Tu navegador no soporta canvas 2D para procesar el logo.');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetWidth, targetHeight);

  const drawWidth = Math.max(1, Math.round(img.width * scale));
  const offsetX = Math.floor((targetWidth - drawWidth) / 2);
  ctx.drawImage(img, offsetX, 0, drawWidth, targetHeight);

  const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
  const raster = rgbaToMonochromeRaster(
    imageData.data,
    targetWidth,
    targetHeight,
    threshold
  );

  const previewData = ctx.createImageData(targetWidth, targetHeight);
  previewData.data.set(raster.previewRgba);
  ctx.putImageData(previewData, 0, 0);

  return {
    logoRasterBase64: bytesToBase64(raster.bytes),
    logoAnchoDots: raster.widthDots,
    logoAltoDots: raster.heightDots,
    previewDataUrl: canvas.toDataURL('image/png'),
  };
}

export function rasterBase64ToPreviewDataUrl(
  base64: string,
  widthDots: number,
  heightDots: number
): string | null {
  if (
    typeof document === 'undefined' ||
    !Number.isInteger(widthDots) ||
    !Number.isInteger(heightDots) ||
    widthDots < 8 ||
    widthDots % 8 !== 0 ||
    heightDots < 1
  ) {
    return null;
  }

  const bytes = base64ToBytes(base64);
  const bytesPerRow = widthDots / 8;
  if (!bytes || bytes.byteLength !== bytesPerRow * heightDots) {
    return null;
  }

  const canvas = document.createElement('canvas');
  canvas.width = widthDots;
  canvas.height = heightDots;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const imgData = ctx.createImageData(widthDots, heightDots);
  for (let y = 0; y < heightDots; y += 1) {
    for (let x = 0; x < widthDots; x += 1) {
      const byteVal = bytes[y * bytesPerRow + (x >> 3)]!;
      const isBlack = (byteVal & (0x80 >> (x & 7))) !== 0;
      const color = isBlack ? 0 : 255;
      const pOffset = (y * widthDots + x) * 4;
      imgData.data[pOffset] = color;
      imgData.data[pOffset + 1] = color;
      imgData.data[pOffset + 2] = color;
      imgData.data[pOffset + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}
