import { describe, expect, test } from 'bun:test';
import { rgbaToMonochromeRaster } from './thermal-logo-encoder.ts';

function makeRgba(
  width: number,
  height: number,
  pixelFn: (x: number, y: number) => [number, number, number, number]
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b, a] = pixelFn(x, y);
      const offset = (y * width + x) * 4;
      buf[offset] = r;
      buf[offset + 1] = g;
      buf[offset + 2] = b;
      buf[offset + 3] = a;
    }
  }
  return buf;
}

describe('rgbaToMonochromeRaster', () => {
  test('empaqueta bits MSB-first para patrones blanco y negro puros', () => {
    // Fila 0: negro, blanco, negro, blanco, negro, blanco, negro, blanco -> 0b10101010 (0xAA)
    // Fila 1: todos negros -> 0xFF
    const rgba = makeRgba(8, 2, (x, y) => {
      if (y === 0) {
        return x % 2 === 0 ? [0, 0, 0, 255] : [255, 255, 255, 255];
      }
      return [0, 0, 0, 255];
    });

    const result = rgbaToMonochromeRaster(rgba, 8, 2, 128);
    expect(result.widthDots).toBe(8);
    expect(result.heightDots).toBe(2);
    expect(result.bytes).toEqual(Uint8Array.from([0xaa, 0xff]));
    expect(result.previewRgba[0]).toBe(0); // (0,0) negro
    expect(result.previewRgba[4]).toBe(255); // (1,0) blanco
  });

  test('mezcla píxeles transparentes sobre fondo blanco', () => {
    const rgba = makeRgba(8, 1, () => [0, 0, 0, 0]);
    const result = rgbaToMonochromeRaster(rgba, 8, 1, 160);
    expect(result.bytes).toEqual(Uint8Array.from([0x00]));
  });

  test('rechaza anchos que no sean múltiplos de 8', () => {
    const rgba = makeRgba(10, 1, () => [0, 0, 0, 255]);
    expect(() => rgbaToMonochromeRaster(rgba, 10, 1)).toThrow();
  });
});
