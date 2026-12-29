import { describe, expect, it } from 'bun:test';
import type { Impresora, PrintJobResult } from '../api/types.ts';
import {
  buildVentaPrintPayload,
  clampCopiasEtiquetaPersonalizada,
  clampCopiasEtiquetaTicket,
  clampCopiasEtiquetaVariacion,
  createPrintDispatcher,
  formatImpresoraResumen,
  selectImpresoraComprobantes,
  selectImpresoraEtiquetas,
  type PrintNotifier,
  type PrintTransportAdapter,
} from './impresion-dispatch.ts';

function makeEpson(overrides: Partial<Impresora> = {}): Impresora {
  return {
    id: 1,
    nombre: 'EPSON Mostrador',
    rol: 'COMPROBANTES',
    modeloPerfil: 'EPSON_TM_T20III',
    protocolo: 'ESC_POS',
    transporte: 'WINDOWS_SPOOLER',
    destino: 'EPSON TM-T20III Receipt',
    puertoTcp: 9100,
    esPredeterminada: true,
    activa: true,
    opciones: {
      anchoPapelMm: 80,
      corteParcial: true,
      abrirCajonEfectivo: true,
      autoImprimirVenta: false,
    },
    createdAt: '2026-12-28T00:00:00.000Z',
    updatedAt: '2026-12-28T00:00:00.000Z',
    ...overrides,
  };
}

function makeRibetec(overrides: Partial<Impresora> = {}): Impresora {
  return {
    id: 2,
    nombre: 'Ribetec Taller',
    rol: 'ETIQUETAS',
    modeloPerfil: 'RIBETEC_RT420ME',
    protocolo: 'ZPL',
    transporte: 'TCP_RAW',
    destino: '192.168.1.50',
    puertoTcp: 9100,
    esPredeterminada: true,
    activa: true,
    opciones: {
      anchoMm: 50,
      altoMm: 25,
      dpi: 203,
      autoImprimirTicket: false,
    },
    createdAt: '2026-12-28T00:00:00.000Z',
    updatedAt: '2026-12-28T00:00:00.000Z',
    ...overrides,
  };
}

function createSpySetup(impresoras: Impresora[], shouldFail = false) {
  const calls: Array<{ method: string; id?: number; payload: unknown }> = [];
  const notifications: Array<{
    level: 'success' | 'info' | 'error';
    message: string;
    description?: string;
    onRetry?: () => void;
  }> = [];
  let browserPrintCount = 0;

  let failNext = shouldFail;

  const okResult = (impresoraId: number, mensaje = 'Impresión enviada'): PrintJobResult => ({
    ok: true,
    mensaje,
    impresoraId,
    impresoraNombre: impresoras.find((p) => p.id === impresoraId)?.nombre ?? 'Impresora',
    bytesEnviados: 128,
  });

  const transport: PrintTransportAdapter = {
    async printComprobanteVenta(ventaId, payload) {
      calls.push({ method: 'printComprobanteVenta', id: ventaId, payload });
      if (failNext) throw new Error('Sin papel o desconectada');
      return okResult(payload.impresoraId ?? 1, `Comprobante #${ventaId} enviado`);
    },
    async abrirCajon(payload) {
      calls.push({ method: 'abrirCajon', payload });
      if (failNext) throw new Error('Puerto ocupado');
      return okResult(payload.impresoraId ?? 1, 'Cajón abierto');
    },
    async printEtiquetaTicket(ticketId, payload) {
      calls.push({ method: 'printEtiquetaTicket', id: ticketId, payload });
      if (failNext) throw new Error('Timeout TCP');
      return okResult(payload.impresoraId ?? 2, `Etiqueta ticket #${ticketId} enviada`);
    },
    async printEtiquetaVariacion(variacionId, payload) {
      calls.push({ method: 'printEtiquetaVariacion', id: variacionId, payload });
      if (failNext) throw new Error('Timeout TCP');
      return okResult(payload.impresoraId ?? 2, `Etiqueta SKU #${variacionId} enviada`);
    },
    async printEtiquetaPersonalizada(payload) {
      calls.push({ method: 'printEtiquetaPersonalizada', payload });
      if (failNext) throw new Error('Timeout TCP');
      return okResult(payload.impresoraId ?? 2, 'Etiqueta personalizada enviada');
    },
  };

  const notifier: PrintNotifier = {
    success(message, description) {
      notifications.push({ level: 'success', message, description });
    },
    info(message, description) {
      notifications.push({ level: 'info', message, description });
    },
    error(message, options) {
      notifications.push({
        level: 'error',
        message,
        description: options?.description,
        onRetry: options?.onRetry,
      });
    },
  };

  const dispatcher = createPrintDispatcher({
    getImpresoras: () => impresoras,
    transport,
    notifier,
    browserPrint: () => {
      browserPrintCount += 1;
    },
  });

  return {
    dispatcher,
    calls,
    notifications,
    getBrowserPrintCount: () => browserPrintCount,
    setFailNext: (value: boolean) => {
      failNext = value;
    },
  };
}

describe('impresion-dispatch', () => {
  it('aisla estrictamente COMPROBANTES (EPSON) y ETIQUETAS (Ribetec) sin cruces', async () => {
    const soloRibetec = [makeRibetec()];
    expect(selectImpresoraComprobantes(soloRibetec)).toBeUndefined();
    expect(selectImpresoraEtiquetas(soloRibetec)?.id).toBe(2);

    const setup1 = createSpySetup(soloRibetec);
    await setup1.dispatcher.comprobantes.imprimirVenta(10);
    await setup1.dispatcher.comprobantes.abrirCajon();
    expect(setup1.calls).toHaveLength(0);
    expect(setup1.notifications.filter((n) => n.level === 'error')).toHaveLength(2);

    const soloEpson = [makeEpson()];
    expect(selectImpresoraEtiquetas(soloEpson)).toBeUndefined();
    expect(selectImpresoraComprobantes(soloEpson)?.id).toBe(1);

    const setup2 = createSpySetup(soloEpson);
    await setup2.dispatcher.etiquetas.imprimirTicket(20);
    await setup2.dispatcher.etiquetas.imprimirVariacion(30);
    await setup2.dispatcher.etiquetas.imprimirPersonalizada({
      qrContenido: 'TK-1001',
      lineas: [],
      copias: 1,
    });
    expect(setup2.calls).toHaveLength(0);
    expect(setup2.notifications.filter((n) => n.level === 'error')).toHaveLength(3);
  });

  it('rechaza impresoras inactivas o con protocolo incompatible al rol', () => {
    const invalidas: Impresora[] = [
      makeEpson({ id: 10, activa: false }),
      makeEpson({ id: 11, protocolo: 'ZPL' }),
      makeRibetec({ id: 12, activa: false }),
      makeRibetec({ id: 13, protocolo: 'ESC_POS' }),
    ];

    expect(selectImpresoraComprobantes(invalidas)).toBeUndefined();
    expect(selectImpresoraEtiquetas(invalidas)).toBeUndefined();
  });

  it('no restringe transporte: Ribetec funciona por cable USB y EPSON por red LAN', async () => {
    const ribetecPorCable = makeRibetec({
      id: 21,
      nombre: 'Ribetec USB',
      transporte: 'WINDOWS_SPOOLER',
      destino: 'Ribetec RT-420ME',
    });
    const epsonPorRed = makeEpson({
      id: 22,
      nombre: 'EPSON Red',
      transporte: 'TCP_RAW',
      destino: '192.168.1.99',
      puertoTcp: 9100,
    });

    expect(formatImpresoraResumen(ribetecPorCable)).toBe('Ribetec USB · Cable USB');
    expect(formatImpresoraResumen(epsonPorRed)).toBe(
      'EPSON Red · Red LAN (192.168.1.99:9100)'
    );

    const setup = createSpySetup([ribetecPorCable, epsonPorRed]);
    await setup.dispatcher.etiquetas.imprimirTicket(5, { copias: 2 });
    await setup.dispatcher.comprobantes.imprimirVenta(9, { metodoPago: 'TARJETA' });

    expect(setup.calls).toEqual([
      {
        method: 'printEtiquetaTicket',
        id: 5,
        payload: { impresoraId: 21, copias: 2 },
      },
      {
        method: 'printComprobanteVenta',
        id: 9,
        payload: { impresoraId: 22 },
      },
    ]);
  });

  it('prioriza la impresora predeterminada dentro de su rol', () => {
    const lista = [
      makeEpson({ id: 1, nombre: 'EPSON Secundaria', esPredeterminada: false }),
      makeEpson({ id: 2, nombre: 'EPSON Principal', esPredeterminada: true }),
      makeRibetec({ id: 3, nombre: 'Ribetec Caja', esPredeterminada: false }),
      makeRibetec({ id: 4, nombre: 'Ribetec Mesa 1', esPredeterminada: true }),
    ];

    expect(selectImpresoraComprobantes(lista)?.id).toBe(2);
    expect(selectImpresoraEtiquetas(lista)?.id).toBe(4);
  });

  it('ejecuta auto-impresión solo cuando la opción está activa y omite toast de éxito', async () => {
    const setupOff = createSpySetup([makeEpson(), makeRibetec()]);
    await setupOff.dispatcher.comprobantes.autoImprimirVentaSiAplica(1);
    await setupOff.dispatcher.etiquetas.autoImprimirTicketSiAplica(2);
    expect(setupOff.calls).toHaveLength(0);

    const setupOn = createSpySetup([
      makeEpson({
        opciones: {
          anchoPapelMm: 80,
          corteParcial: true,
          abrirCajonEfectivo: true,
          autoImprimirVenta: true,
        },
      }),
      makeRibetec({
        opciones: {
          anchoMm: 50,
          altoMm: 25,
          dpi: 203,
          autoImprimirTicket: true,
        },
      }),
    ]);

    await setupOn.dispatcher.comprobantes.autoImprimirVentaSiAplica(11, {
      metodoPago: 'EFECTIVO',
      montoRecibido: 500,
      cambio: 50,
    });
    await setupOn.dispatcher.etiquetas.autoImprimirTicketSiAplica(22);

    expect(setupOn.calls).toHaveLength(2);
    expect(setupOn.notifications).toHaveLength(0);
  });

  it('incluye nombre, medio de conexión y reintento funcional ante fallo en cualquier canal', async () => {
    const setup = createSpySetup([makeEpson(), makeRibetec()], true);

    await setup.dispatcher.comprobantes.abrirCajon();
    await setup.dispatcher.etiquetas.imprimirVariacion(77, {
      sku: 'BAT-IP13',
      copias: 3,
      incluirPrecio: true,
    });

    expect(setup.notifications).toHaveLength(2);
    expect(setup.notifications[0]?.description).toContain('EPSON Mostrador · Cable USB');
    expect(setup.notifications[1]?.message).toContain('BAT-IP13');
    expect(setup.notifications[1]?.description).toContain(
      'Ribetec Taller · Red LAN (192.168.1.50:9100)'
    );

    setup.setFailNext(false);
    setup.notifications[0]?.onRetry?.();
    setup.notifications[1]?.onRetry?.();
    await Promise.resolve();
    await Promise.resolve();

    expect(setup.calls).toHaveLength(4);
    expect(setup.notifications.filter((n) => n.level === 'success')).toHaveLength(2);
  });

  it('usa fallback del navegador solo cuando se solicita explícitamente', async () => {
    const setup = createSpySetup([makeRibetec()]);
    await setup.dispatcher.comprobantes.imprimirVenta(50, {
      fallbackNavegador: true,
    });

    expect(setup.getBrowserPrintCount()).toBe(1);
    expect(setup.notifications[0]?.level).toBe('info');
  });

  it('acota copias y arma payload de venta solo con efectivo en EFECTIVO', () => {
    expect(clampCopiasEtiquetaTicket(0)).toBe(1);
    expect(clampCopiasEtiquetaTicket('99')).toBe(20);
    expect(clampCopiasEtiquetaVariacion('99')).toBe(50);
    expect(clampCopiasEtiquetaPersonalizada('abc')).toBe(1);

    expect(
      buildVentaPrintPayload({
        impresoraId: 1,
        metodoPago: 'EFECTIVO',
        montoRecibido: 200,
        cambio: 50,
      })
    ).toEqual({
      impresoraId: 1,
      montoRecibido: 200,
      cambio: 50,
    });

    expect(
      buildVentaPrintPayload({
        impresoraId: 1,
        metodoPago: 'TARJETA',
        montoRecibido: 200,
        cambio: 50,
        abrirCajon: false,
      })
    ).toEqual({
      impresoraId: 1,
      abrirCajon: false,
    });
  });
});
