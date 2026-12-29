import { sql } from "drizzle-orm";
import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

const isoNowSql = sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`;

const createdAtCol = (name = "createdAt") =>
  text(name)
    .notNull()
    .default(isoNowSql)
    .$defaultFn(() => new Date().toISOString());

const updatedAtCol = () =>
  text("updatedAt")
    .notNull()
    .$defaultFn(() => new Date().toISOString())
    .$onUpdateFn(() => new Date().toISOString());

// 1. Módulo de Seguridad y Auditoría
export const Usuario = sqliteTable("Usuario", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  nombre: text("nombre").notNull(),
  rol: text("rol").notNull().default("TECNICO"),
  pin: text("pin").notNull(),
  activo: integer("activo").notNull().default(1),
  createdAt: createdAtCol("createdAt"),
  updatedAt: updatedAtCol(),
});

export const CorteCaja = sqliteTable("CorteCaja", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  usuarioId: integer("usuarioId").notNull(),
  fechaApertura: createdAtCol("fechaApertura"),
  fechaCierre: text("fechaCierre"),
  montoInicial: real("montoInicial").notNull().default(0),
  montoCalculado: real("montoCalculado").notNull().default(0),
  montoReal: real("montoReal"),
  diferencia: real("diferencia"),
  estado: text("estado").notNull().default("ABIERTO"),
  notas: text("notas"),
  createdAt: createdAtCol("createdAt"),
  updatedAt: updatedAtCol(),
});

// 2. Módulo de Clientes
export const Cliente = sqliteTable("Cliente", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  nombre: text("nombre").notNull(),
  telefono: text("telefono").notNull().unique(),
  notas: text("notas"),
  createdAt: createdAtCol("createdAt"),
  updatedAt: updatedAtCol(),
});

// 3. Módulo de Inventario
export const Categoria = sqliteTable("Categoria", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  nombre: text("nombre").notNull().unique(),
  createdAt: createdAtCol("createdAt"),
  updatedAt: updatedAtCol(),
});

export const Producto = sqliteTable("Producto", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  categoriaId: integer("categoriaId").notNull(),
  nombre: text("nombre").notNull(),
  descripcion: text("descripcion"),
  esServicio: integer("esServicio").notNull().default(0),
  activo: integer("activo").notNull().default(1),
  createdAt: createdAtCol("createdAt"),
  updatedAt: updatedAtCol(),
});

export const Variacion = sqliteTable("Variacion", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  productoId: integer("productoId").notNull(),
  codigo: text("codigo").notNull().unique(),
  nombre: text("nombre").notNull(),
  precioBase: real("precioBase").notNull().default(0),
  stock: integer("stock").notNull().default(0),
  createdAt: createdAtCol("createdAt"),
  updatedAt: updatedAtCol(),
});

export const VariacionImagen = sqliteTable("VariacionImagen", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  variacionId: integer("variacionId"),
  url: text("url").notNull(),
  nombreOriginal: text("nombreOriginal").notNull(),
  mimeType: text("mimeType").notNull(),
  tamanoBytes: integer("tamanoBytes").notNull(),
  orden: integer("orden").notNull().default(0),
  createdAt: createdAtCol("createdAt"),
});

// 4. Módulo de Taller (Flujo Core)
export const Ticket = sqliteTable("Ticket", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  folio: text("folio").notNull().unique(),
  clienteId: integer("clienteId").notNull(),
  tecnicoId: integer("tecnicoId"),
  estado: text("estado").notNull().default("RECIBIDO"),
  dispositivo: text("dispositivo").notNull(),
  falla: text("falla").notNull(),
  contrasena: text("contrasena"),
  accesorios: text("accesorios"),
  fotoRecepcion: text("fotoRecepcion"),
  fotoAccesorios: text("fotoAccesorios"),
  costoTotal: real("costoTotal").notNull().default(0),
  saldoPendiente: real("saldoPendiente").notNull().default(0),
  createdAt: createdAtCol("createdAt"),
  updatedAt: updatedAtCol(),
});

export const TicketAdjunto = sqliteTable("TicketAdjunto", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  ticketId: integer("ticketId"),
  tipo: text("tipo").notNull(),
  url: text("url").notNull(),
  nombreOriginal: text("nombreOriginal").notNull(),
  mimeType: text("mimeType").notNull(),
  tamanoBytes: integer("tamanoBytes").notNull(),
  duracionSegundos: real("duracionSegundos"),
  createdAt: createdAtCol("createdAt"),
});

export const Bitacora = sqliteTable("Bitacora", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  ticketId: integer("ticketId").notNull(),
  usuarioId: integer("usuarioId").notNull(),
  nota: text("nota").notNull(),
  esPrivada: integer("esPrivada").notNull().default(0),
  createdAt: createdAtCol("createdAt"),
  updatedAt: updatedAtCol(),
});

export const HistorialPago = sqliteTable("HistorialPago", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  ticketId: integer("ticketId").notNull(),
  usuarioId: integer("usuarioId").notNull(),
  corteCajaId: integer("corteCajaId"),
  monto: real("monto").notNull(),
  metodoPago: text("metodoPago").notNull().default("EFECTIVO"),
  notas: text("notas"),
  fecha: createdAtCol("fecha"),
});

// 5. Módulo de Punto de Venta (Mostrador)
export const Venta = sqliteTable("Venta", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  corteCajaId: integer("corteCajaId"),
  clienteId: integer("clienteId"),
  usuarioId: integer("usuarioId").notNull(),
  total: real("total").notNull().default(0),
  metodoPago: text("metodoPago").notNull().default("EFECTIVO"),
  montoEfectivo: real("montoEfectivo").notNull().default(0),
  montoTarjeta: real("montoTarjeta").notNull().default(0),
  notas: text("notas"),
  fecha: createdAtCol("fecha"),
});

export const VentaDetalle = sqliteTable("VentaDetalle", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  ventaId: integer("ventaId").notNull(),
  variacionId: integer("variacionId").notNull(),
  cantidad: integer("cantidad").notNull().default(1),
  precioUnit: real("precioUnit").notNull().default(0),
  subtotal: real("subtotal").notNull().default(0),
});

// 6. Módulo de Impresión Térmica
export const Impresora = sqliteTable("Impresora", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  nombre: text("nombre").notNull(),
  rol: text("rol").notNull(),
  modeloPerfil: text("modeloPerfil").notNull(),
  protocolo: text("protocolo").notNull(),
  transporte: text("transporte").notNull(),
  destino: text("destino").notNull(),
  puertoTcp: integer("puertoTcp").notNull().default(9100),
  esPredeterminada: integer("esPredeterminada").notNull().default(0),
  activa: integer("activa").notNull().default(1),
  opcionesJson: text("opcionesJson").notNull().default("{}"),
  createdAt: createdAtCol("createdAt"),
  updatedAt: updatedAtCol(),
});

export const ConfiguracionNegocio = sqliteTable("ConfiguracionNegocio", {
  id: integer("id").primaryKey(),
  nombreComercial: text("nombreComercial").notNull().default("TicketFlow"),
  direccion: text("direccion"),
  telefono: text("telefono"),
  pieComprobante: text("pieComprobante").default("¡Gracias por su preferencia!"),
  urlPortalPublico: text("urlPortalPublico"),
  logoRasterBase64: text("logoRasterBase64"),
  logoAnchoDots: integer("logoAnchoDots"),
  logoAltoDots: integer("logoAltoDots"),
  updatedAt: updatedAtCol(),
});
