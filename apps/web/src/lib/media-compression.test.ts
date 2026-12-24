import { describe, expect, it } from 'bun:test';
import {
  CATALOG_IMAGE_MAX_DIMENSION,
  computeScaledImageDimensions,
  resolveCanvasBlobFormat,
} from './media-compression';

describe('media-compression catalog image helpers', () => {
  it('CATALOG_IMAGE_MAX_DIMENSION is 1600', () => {
    expect(CATALOG_IMAGE_MAX_DIMENSION).toBe(1600);
  });

  it('computeScaledImageDimensions keeps dimensions within maxDim', () => {
    expect(computeScaledImageDimensions(800, 600, 1600)).toEqual({ width: 800, height: 600 });
    expect(computeScaledImageDimensions(1600, 1600, 1600)).toEqual({ width: 1600, height: 1600 });
  });

  it('computeScaledImageDimensions scales landscape, portrait, and square proportionally', () => {
    expect(computeScaledImageDimensions(3200, 1600, 1600)).toEqual({ width: 1600, height: 800 });
    expect(computeScaledImageDimensions(1200, 3200, 1600)).toEqual({ width: 600, height: 1600 });
    expect(computeScaledImageDimensions(2400, 2400, 1600)).toEqual({ width: 1600, height: 1600 });
  });

  it('resolveCanvasBlobFormat keeps webp when browser supports it', () => {
    expect(resolveCanvasBlobFormat('image/webp', 'image/webp')).toEqual({
      mimeType: 'image/webp',
      ext: 'webp',
    });
  });

  it('resolveCanvasBlobFormat falls back to jpeg when Safari degrades webp to png or empty', () => {
    expect(resolveCanvasBlobFormat('image/webp', 'image/png')).toEqual({
      mimeType: 'image/jpeg',
      ext: 'jpg',
    });
    expect(resolveCanvasBlobFormat('image/webp', '')).toEqual({
      mimeType: 'image/jpeg',
      ext: 'jpg',
    });
    expect(resolveCanvasBlobFormat('image/webp', undefined)).toEqual({
      mimeType: 'image/jpeg',
      ext: 'jpg',
    });
  });
});
