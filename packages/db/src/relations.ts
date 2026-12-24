import { defineRelations } from "drizzle-orm";
import * as schema from "./schema.ts";

export const relations = defineRelations(schema, (r) => ({
  Usuario: {
    cortesCaja: r.many.CorteCaja({
      from: r.Usuario.id,
      to: r.CorteCaja.usuarioId,
    }),
    tickets: r.many.Ticket({
      from: r.Usuario.id,
      to: r.Ticket.tecnicoId,
    }),
    pagosCobrados: r.many.HistorialPago({
      from: r.Usuario.id,
      to: r.HistorialPago.usuarioId,
    }),
    notasBitacora: r.many.Bitacora({
      from: r.Usuario.id,
      to: r.Bitacora.usuarioId,
    }),
    ventas: r.many.Venta({
      from: r.Usuario.id,
      to: r.Venta.usuarioId,
    }),
  },
  CorteCaja: {
    usuario: r.one.Usuario({
      from: r.CorteCaja.usuarioId,
      to: r.Usuario.id,
      optional: false,
    }),
    ventas: r.many.Venta({
      from: r.CorteCaja.id,
      to: r.Venta.corteCajaId,
    }),
    pagosCobrados: r.many.HistorialPago({
      from: r.CorteCaja.id,
      to: r.HistorialPago.corteCajaId,
    }),
  },
  Cliente: {
    tickets: r.many.Ticket({
      from: r.Cliente.id,
      to: r.Ticket.clienteId,
    }),
    ventas: r.many.Venta({
      from: r.Cliente.id,
      to: r.Venta.clienteId,
    }),
  },
  Categoria: {
    productos: r.many.Producto({
      from: r.Categoria.id,
      to: r.Producto.categoriaId,
    }),
  },
  Producto: {
    categoria: r.one.Categoria({
      from: r.Producto.categoriaId,
      to: r.Categoria.id,
      optional: false,
    }),
    variaciones: r.many.Variacion({
      from: r.Producto.id,
      to: r.Variacion.productoId,
    }),
  },
  Variacion: {
    producto: r.one.Producto({
      from: r.Variacion.productoId,
      to: r.Producto.id,
      optional: false,
    }),
    imagenes: r.many.VariacionImagen({
      from: r.Variacion.id,
      to: r.VariacionImagen.variacionId,
    }),
    ventaDetalles: r.many.VentaDetalle({
      from: r.Variacion.id,
      to: r.VentaDetalle.variacionId,
    }),
  },
  VariacionImagen: {
    variacion: r.one.Variacion({
      from: r.VariacionImagen.variacionId,
      to: r.Variacion.id,
      optional: true,
    }),
  },
  Ticket: {
    cliente: r.one.Cliente({
      from: r.Ticket.clienteId,
      to: r.Cliente.id,
      optional: false,
    }),
    tecnico: r.one.Usuario({
      from: r.Ticket.tecnicoId,
      to: r.Usuario.id,
      optional: true,
    }),
    adjuntos: r.many.TicketAdjunto({
      from: r.Ticket.id,
      to: r.TicketAdjunto.ticketId,
    }),
    bitacora: r.many.Bitacora({
      from: r.Ticket.id,
      to: r.Bitacora.ticketId,
    }),
    historialPagos: r.many.HistorialPago({
      from: r.Ticket.id,
      to: r.HistorialPago.ticketId,
    }),
  },
  TicketAdjunto: {
    ticket: r.one.Ticket({
      from: r.TicketAdjunto.ticketId,
      to: r.Ticket.id,
      optional: true,
    }),
  },
  Bitacora: {
    ticket: r.one.Ticket({
      from: r.Bitacora.ticketId,
      to: r.Ticket.id,
      optional: false,
    }),
    usuario: r.one.Usuario({
      from: r.Bitacora.usuarioId,
      to: r.Usuario.id,
      optional: false,
    }),
  },
  HistorialPago: {
    ticket: r.one.Ticket({
      from: r.HistorialPago.ticketId,
      to: r.Ticket.id,
      optional: false,
    }),
    usuario: r.one.Usuario({
      from: r.HistorialPago.usuarioId,
      to: r.Usuario.id,
      optional: false,
    }),
    corteCaja: r.one.CorteCaja({
      from: r.HistorialPago.corteCajaId,
      to: r.CorteCaja.id,
      optional: true,
    }),
  },
  Venta: {
    corteCaja: r.one.CorteCaja({
      from: r.Venta.corteCajaId,
      to: r.CorteCaja.id,
      optional: true,
    }),
    cliente: r.one.Cliente({
      from: r.Venta.clienteId,
      to: r.Cliente.id,
      optional: true,
    }),
    usuario: r.one.Usuario({
      from: r.Venta.usuarioId,
      to: r.Usuario.id,
      optional: false,
    }),
    detalles: r.many.VentaDetalle({
      from: r.Venta.id,
      to: r.VentaDetalle.ventaId,
    }),
  },
  VentaDetalle: {
    venta: r.one.Venta({
      from: r.VentaDetalle.ventaId,
      to: r.Venta.id,
      optional: false,
    }),
    variacion: r.one.Variacion({
      from: r.VentaDetalle.variacionId,
      to: r.Variacion.id,
      optional: false,
    }),
  },
}));
