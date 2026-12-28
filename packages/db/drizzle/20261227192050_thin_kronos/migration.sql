CREATE TABLE `ConfiguracionNegocio` (
	`id` integer PRIMARY KEY,
	`nombreComercial` text DEFAULT 'TicketFlow' NOT NULL,
	`direccion` text,
	`telefono` text,
	`pieComprobante` text DEFAULT '¡Gracias por su preferencia!',
	`urlPortalPublico` text,
	`logoRasterBase64` text,
	`logoAnchoDots` integer,
	`logoAltoDots` integer,
	`updatedAt` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `Impresora` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`nombre` text NOT NULL,
	`rol` text NOT NULL,
	`modeloPerfil` text NOT NULL,
	`protocolo` text NOT NULL,
	`transporte` text NOT NULL,
	`destino` text NOT NULL,
	`puertoTcp` integer DEFAULT 9100 NOT NULL,
	`esPredeterminada` integer DEFAULT 0 NOT NULL,
	`activa` integer DEFAULT 1 NOT NULL,
	`opcionesJson` text DEFAULT '{}' NOT NULL,
	`createdAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updatedAt` text NOT NULL
);
