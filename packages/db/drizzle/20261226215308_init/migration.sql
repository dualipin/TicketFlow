CREATE TABLE `Bitacora` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`ticketId` integer NOT NULL,
	`usuarioId` integer NOT NULL,
	`nota` text NOT NULL,
	`esPrivada` integer DEFAULT 0 NOT NULL,
	`createdAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updatedAt` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `Categoria` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`nombre` text NOT NULL UNIQUE,
	`createdAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updatedAt` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `Cliente` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`nombre` text NOT NULL,
	`telefono` text NOT NULL UNIQUE,
	`notas` text,
	`createdAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updatedAt` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `CorteCaja` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`usuarioId` integer NOT NULL,
	`fechaApertura` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`fechaCierre` text,
	`montoInicial` real DEFAULT 0 NOT NULL,
	`montoCalculado` real DEFAULT 0 NOT NULL,
	`montoReal` real,
	`diferencia` real,
	`estado` text DEFAULT 'ABIERTO' NOT NULL,
	`notas` text,
	`createdAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updatedAt` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `HistorialPago` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`ticketId` integer NOT NULL,
	`usuarioId` integer NOT NULL,
	`corteCajaId` integer,
	`monto` real NOT NULL,
	`metodoPago` text DEFAULT 'EFECTIVO' NOT NULL,
	`notas` text,
	`fecha` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `Producto` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`categoriaId` integer NOT NULL,
	`nombre` text NOT NULL,
	`descripcion` text,
	`esServicio` integer DEFAULT 0 NOT NULL,
	`activo` integer DEFAULT 1 NOT NULL,
	`createdAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updatedAt` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `Ticket` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`folio` text NOT NULL UNIQUE,
	`clienteId` integer NOT NULL,
	`tecnicoId` integer,
	`estado` text DEFAULT 'RECIBIDO' NOT NULL,
	`dispositivo` text NOT NULL,
	`falla` text NOT NULL,
	`contrasena` text,
	`accesorios` text,
	`fotoRecepcion` text,
	`fotoAccesorios` text,
	`costoTotal` real DEFAULT 0 NOT NULL,
	`saldoPendiente` real DEFAULT 0 NOT NULL,
	`createdAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updatedAt` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `TicketAdjunto` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`ticketId` integer,
	`tipo` text NOT NULL,
	`url` text NOT NULL,
	`nombreOriginal` text NOT NULL,
	`mimeType` text NOT NULL,
	`tamanoBytes` integer NOT NULL,
	`duracionSegundos` real,
	`createdAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `Usuario` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`nombre` text NOT NULL,
	`rol` text DEFAULT 'TECNICO' NOT NULL,
	`pin` text NOT NULL,
	`activo` integer DEFAULT 1 NOT NULL,
	`createdAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updatedAt` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `Variacion` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`productoId` integer NOT NULL,
	`codigo` text NOT NULL UNIQUE,
	`nombre` text NOT NULL,
	`precioBase` real DEFAULT 0 NOT NULL,
	`stock` integer DEFAULT 0 NOT NULL,
	`createdAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updatedAt` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `VariacionImagen` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`variacionId` integer,
	`url` text NOT NULL,
	`nombreOriginal` text NOT NULL,
	`mimeType` text NOT NULL,
	`tamanoBytes` integer NOT NULL,
	`orden` integer DEFAULT 0 NOT NULL,
	`createdAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `Venta` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`corteCajaId` integer,
	`clienteId` integer,
	`usuarioId` integer NOT NULL,
	`total` real DEFAULT 0 NOT NULL,
	`metodoPago` text DEFAULT 'EFECTIVO' NOT NULL,
	`notas` text,
	`fecha` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `VentaDetalle` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`ventaId` integer NOT NULL,
	`variacionId` integer NOT NULL,
	`cantidad` integer DEFAULT 1 NOT NULL,
	`precioUnit` real DEFAULT 0 NOT NULL,
	`subtotal` real DEFAULT 0 NOT NULL
);
