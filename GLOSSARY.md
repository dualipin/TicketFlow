# TicketFlow

Sistema integral de Punto de Venta y taller de reparaciones diseñado para operar de forma continua en mostrador local con trazabilidad técnica, control financiero por turnos y comunicación con clientes.

## Language

**Ticket**:
Registro de recepción y reparación de un dispositivo en el taller, identificado por un folio único (`TK-XXXX`).
_Avoid_: Orden de servicio, recibo, ticket de venta

**Venta**:
Operación comercial de mostrador que agrupa uno o más ítems vendidos con su precio unitario sellado al momento del cobro.
_Avoid_: Ticket de venta, orden, factura

**Producto**:
Entrada del catálogo comercial que agrupa artículos físicos o servicios bajo una categoría.
_Avoid_: Artículo, ítem

**Variación**:
Unidad vendible concreta de un Producto, con código SKU único, precio base, existencias y sus fotografías de catálogo (obligatorias en Productos físicos).
_Avoid_: Variante, SKU (como sustituto de la entidad)

**Servicio**:
Trabajo o mano de obra con precio ajustable al cobrar que nunca descuenta existencias.

**Corte de Caja**:
Periodo financiero abierto por un Usuario donde se consolidan cobros de Ventas y pagos de Tickets hasta su cierre.
_Avoid_: Turno, caja diaria

**Arqueo**:
Conteo físico del efectivo en caja al cerrar un Corte de Caja, comparado contra el saldo calculado para determinar sobrante o faltante.

**Bitácora**:
Historial cronológico de notas de un Ticket, clasificado en Nota Pública (visible para el Cliente) y Nota Privada (uso interno del taller).

**Fiado por Confianza**:
Entrega de un dispositivo al Cliente manteniendo un saldo pendiente de liquidación.

**Pago Mixto**:
Liquidación de una Venta dividida entre efectivo y tarjeta, donde solo la porción en efectivo impacta el Arqueo del Corte de Caja.

**Cliente**:
Persona dueña del dispositivo o compradora en mostrador, identificada de forma única por su teléfono.
_Avoid_: Cuenta, comprador

**Usuario**:
Operador interno del taller (`ADMIN`, `TECNICO`, `MOSTRADOR`) que ejecuta acciones auditables en el sistema.
_Avoid_: Cuenta, empleado, perfil

**Comprobante**:
Documento térmico impreso en formato ESC/POS que respalda una `Venta`, un abono de `Ticket` o un cierre de `Corte de Caja`.
_Avoid_: Ticket de venta, recibo, factura

**Etiqueta**:
Pieza térmica adhesiva con código QR e información clave generada en ZPL para identificar un `Ticket`, una `Variación` o contenido libre personalizado.
_Avoid_: Calcomanía, sticker

**Impresora**:
Periférico térmico registrado en TicketFlow bajo un rol operativo (`COMPROBANTES` o `ETIQUETAS`) y un transporte físico (`WINDOWS_SPOOLER` o `TCP_RAW`).
