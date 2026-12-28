/**
 * Jerarquía de query keys para Impresión Térmica.
 */
export const impresionKeys = {
  all: ['impresion'] as const,
  impresoras: () => [...impresionKeys.all, 'impresoras'] as const,
  colasLocales: () => [...impresionKeys.all, 'colas-locales'] as const,
  redDescubrir: () => [...impresionKeys.all, 'red-descubrir'] as const,
  negocio: () => [...impresionKeys.all, 'negocio'] as const,
};
