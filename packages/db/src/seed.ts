import { db, type TicketFlowDb } from "./index.ts";
import {
  Bitacora,
  Categoria,
  Cliente,
  CorteCaja,
  HistorialPago,
  Producto,
  Ticket,
  Usuario,
  Variacion,
} from "./schema.ts";

export async function ensureInitialAdmin(database: TicketFlowDb = db): Promise<boolean> {
  const existingUsers = await database
    .select({ id: Usuario.id })
    .from(Usuario)
    .limit(1);
  if (existingUsers.length > 0) {
    return false;
  }

  await database.insert(Usuario).values({
    nombre: "Administrador",
    rol: "ADMIN",
    pin: await Bun.password.hash("1234"),
    activo: 1,
  });

  console.log("Initial ADMIN user created (PIN: 1234).");
  return true;
}

export async function seed(database: TicketFlowDb = db): Promise<void> {
  const existingUsers = await database.select({ id: Usuario.id }).from(Usuario).limit(1);
  if (existingUsers.length > 0) {
    return;
  }

  console.log("Seeding database according to Architecture.md...");

  // 1. Usuarios
  await database.insert(Usuario).values({
    nombre: "Administrador",
    rol: "ADMIN",
    pin: await Bun.password.hash("1234"),
    activo: 1,
  });

  const [tecnico] = await database
    .insert(Usuario)
    .values({
      nombre: "Daniel (Técnico)",
      rol: "TECNICO",
      pin: await Bun.password.hash("2222"),
      activo: 1,
    })
    .returning();

  const [mostrador] = await database
    .insert(Usuario)
    .values({
      nombre: "Mariana (Mostrador)",
      rol: "MOSTRADOR",
      pin: await Bun.password.hash("3333"),
      activo: 1,
    })
    .returning();

  // 2. Corte de Caja inicial abierto
  const [corteCaja] = await database
    .insert(CorteCaja)
    .values({
      usuarioId: mostrador.id,
      montoInicial: 500.0,
      montoCalculado: 500.0,
      estado: "ABIERTO",
      notas: "Apertura de turno matutino",
    })
    .returning();

  // 3. Clientes
  const [clienteRoberto] = await database
    .insert(Cliente)
    .values({
      nombre: "Roberto Gómez",
      telefono: "5215511223344",
      notas: "Cliente frecuente de la zona",
    })
    .returning();

  const [clienteLaura] = await database
    .insert(Cliente)
    .values({
      nombre: "Laura Martínez",
      telefono: "5215599887766",
      notas: "Recomendada por Roberto",
    })
    .returning();

  // 4. Categorías
  const [catRefacciones] = await database
    .insert(Categoria)
    .values({ nombre: "Refacciones" })
    .returning();
  const [catAccesorios] = await database
    .insert(Categoria)
    .values({ nombre: "Accesorios" })
    .returning();
  const [catServicios] = await database
    .insert(Categoria)
    .values({ nombre: "Servicios de Taller" })
    .returning();

  // 5. Productos y Variaciones
  const [prodPantalla] = await database
    .insert(Producto)
    .values({
      categoriaId: catRefacciones.id,
      nombre: "Pantalla iPhone 11 Incell",
      descripcion: "Pantalla de alta calidad con TrueTone compatible",
      esServicio: 0,
    })
    .returning();
  await database.insert(Variacion).values({
    productoId: prodPantalla.id,
    codigo: "REF-PNT-IP11",
    nombre: "Negro",
    precioBase: 850.0,
    stock: 5,
  });

  const [prodBateria] = await database
    .insert(Producto)
    .values({
      categoriaId: catRefacciones.id,
      nombre: "Batería iPhone 11 Premium",
      descripcion: "Batería de repuesto 3110 mAh",
      esServicio: 0,
    })
    .returning();
  await database.insert(Variacion).values({
    productoId: prodBateria.id,
    codigo: "REF-BAT-IP11",
    nombre: "Estándar 3110mAh",
    precioBase: 450.0,
    stock: 8,
  });

  const [prodFunda] = await database
    .insert(Producto)
    .values({
      categoriaId: catAccesorios.id,
      nombre: "Funda de Silicón Uso Rudo",
      descripcion: "Funda antichoques esquinas reforzadas",
      esServicio: 0,
    })
    .returning();
  await database.insert(Variacion).values([
    {
      productoId: prodFunda.id,
      codigo: "ACC-FND-NEG",
      nombre: "Negro",
      precioBase: 150.0,
      stock: 10,
    },
    {
      productoId: prodFunda.id,
      codigo: "ACC-FND-AZL",
      nombre: "Azul Marino",
      precioBase: 150.0,
      stock: 6,
    },
  ]);

  const [prodCargador] = await database
    .insert(Producto)
    .values({
      categoriaId: catAccesorios.id,
      nombre: "Cargador Carga Rápida 20W USB-C",
      descripcion: "Cubo de carga rápida certificación CE",
      esServicio: 0,
    })
    .returning();
  await database.insert(Variacion).values({
    productoId: prodCargador.id,
    codigo: "ACC-CHG-20W",
    nombre: "Blanco",
    precioBase: 220.0,
    stock: 12,
  });

  const [prodFormateo] = await database
    .insert(Producto)
    .values({
      categoriaId: catServicios.id,
      nombre: "Formateo e Instalación de SO",
      descripcion: "Respaldo básico, instalación limpia de Windows/Mac y drivers",
      esServicio: 1,
    })
    .returning();
  await database.insert(Variacion).values({
    productoId: prodFormateo.id,
    codigo: "SRV-FORM-01",
    nombre: "Servicio PC / Laptop",
    precioBase: 350.0,
    stock: 0,
  });

  const [prodSoldadura] = await database
    .insert(Producto)
    .values({
      categoriaId: catServicios.id,
      nombre: "Microsoldadura / Reparación Placa",
      descripcion: "Detección de cortos, reballing y cambio de integrados",
      esServicio: 1,
    })
    .returning();
  await database.insert(Variacion).values({
    productoId: prodSoldadura.id,
    codigo: "SRV-SOLD-01",
    nombre: "Diagnóstico y Soldadura",
    precioBase: 650.0,
    stock: 0,
  });

  // 6. Tickets de Taller (Flujo Core)
  const [ticket1] = await database
    .insert(Ticket)
    .values({
      folio: "TK-1001",
      clienteId: clienteRoberto.id,
      tecnicoId: tecnico.id,
      estado: "EN_REPARACION",
      dispositivo: "iPhone 11 Negro",
      falla: "No enciende tras golpe; pantalla estrellada",
      contrasena: "1994",
      accesorios: "Funda de silicón azul",
      fotoRecepcion: "/uploads/tickets/demo-recepcion-1001.jpg",
      fotoAccesorios: "/uploads/tickets/demo-accesorios-1001.jpg",
      costoTotal: 1100.0,
      saldoPendiente: 600.0,
    })
    .returning();

  await database.insert(HistorialPago).values({
    ticketId: ticket1.id,
    usuarioId: mostrador.id,
    corteCajaId: corteCaja.id,
    monto: 500.0,
    metodoPago: "EFECTIVO",
    notas: "Anticipo al dejar el equipo",
  });

  await database.insert(Bitacora).values([
    {
      ticketId: ticket1.id,
      usuarioId: mostrador.id,
      nota: "Equipo recibido en mostrador con pantalla rota. Se solicita anticipo de $500.",
      esPrivada: 0,
    },
    {
      ticketId: ticket1.id,
      usuarioId: tecnico.id,
      nota: "Revisión técnica interna: Corto localizado en capacitor C3201 de línea primaria. Procediendo a desoldar.",
      esPrivada: 1,
    },
  ]);

  const [ticket2] = await database
    .insert(Ticket)
    .values({
      folio: "TK-1002",
      clienteId: clienteLaura.id,
      tecnicoId: tecnico.id,
      estado: "RECIBIDO",
      dispositivo: "Samsung Galaxy A52",
      falla: "Falso contacto en centro de carga, carga muy lento o se desconecta",
      contrasena: "Patrón L",
      accesorios: "Sin accesorios",
      costoTotal: 400.0,
      saldoPendiente: 400.0,
    })
    .returning();

  await database.insert(Bitacora).values({
    ticketId: ticket2.id,
    usuarioId: mostrador.id,
    nota: "Equipo recibido para cambio o limpieza de centro de carga.",
    esPrivada: 0,
  });

  console.log("Database seeded successfully!");
}
