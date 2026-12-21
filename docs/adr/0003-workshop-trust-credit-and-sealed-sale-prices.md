---
status: accepted
---

# Workshop trust credit and sealed sale prices

En la operación real del taller, un Cliente puede retirar su equipo reparado dejando un adeudo pendiente (*Fiado por Confianza*), y un técnico puede ajustar el cobro de un Servicio (como microsoldadura) según la dificultad real del trabajo. Por ello desacoplamos el estado operativo del Ticket (`ENTREGADO`) de su saldo financiero (`saldoPendiente > 0`), y sellamos `precioUnit` directamente en cada registro de detalle al concretar una Venta en lugar de leerlo dinámicamente del catálogo.

## Consequences

- Cambiar el `precioBase` de una Variación en inventario nunca altera el historial financiero ni el Arqueo de Cortes de Caja pasados.
- Las vistas de Taller y cobranza deben consultar `saldoPendiente` de forma explícita y advertir al operador cuando se entrega un equipo sin liquidar el total.
