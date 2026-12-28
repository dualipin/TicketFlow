export type {
  TicketEstado,
  MetodoPago,
  MetodoPagoVenta,
  RolUsuario,
  TipoAdjunto,
  CorteCajaEstado,
  Usuario,
  OperadorPublico,
  AuthUser,
  CreateUsuarioInput,
  UpdateUsuarioInput,
  LoginPinPayload,
  LoginResponse,
  MeResponse,
  Cliente,
  Bitacora,
  HistorialPago,
  TicketAdjunto,
  Ticket,
  TicketFilters,
  CreateTicketInput,
  UpdateTicketStatusInput,
  AddBitacoraInput,
  UpdateTicketCostoInput,
  RegisterPagoInput,
  CreateClienteInput,
  Categoria,
  Producto,
  Variacion,
  VariacionImagen,
  VariacionWithProducto,
  ProductoWithDetails,
  CreateCategoriaInput,
  CreateProductoVariacionInput,
  CreateProductoInput,
  UpdateProductoInput,
  DeleteProductoResult,
  VentaDetalle,
  Venta,
  CreateVentaItemInput,
  CreateVentaInput,
  VentaFilters,
  CorteCaja,
  CorteCajaActivo,
  CorteCajaActivoResponse,
  AbrirCorteInput,
  CerrarCorteInput,
  CerrarCorteResumen,
  CerrarCorteResponse,
  RolImpresora,
  ProtocoloImpresora,
  TransporteImpresora,
  PerfilImpresora,
  AnchoPapelComprobante,
  DpiEtiqueta,
  OpcionesComprobante,
  OpcionesEtiqueta,
  OpcionesImpresora,
  CreateImpresoraInput,
  UpdateImpresoraInput,
  UpdateConfiguracionNegocioInput,
  PrintComprobanteVentaInput,
  AbrirCajonInput,
  PrintEtiquetaTicketInput,
  PrintEtiquetaVariacionInput,
  PrintEtiquetaPersonalizadaInput,
  Impresora,
  ConfiguracionNegocio,
  ColaImpresionLocal,
  PrintJobResult,
  OrigenDescubrimientoRed,
  ImpresoraRedDetectada,
  ResultadoDescubrimientoRed,
  DiscoverImpresorasRedQueryInput,
} from '@ticketflow/shared';

// Cart item for client state in POS terminal (UI-only state)
export interface CartItem {
  variacionId: number;
  productoId: number;
  productoNombre: string;
  variacionNombre: string;
  codigo: string;
  esServicio: boolean;
  precioBase: number;
  precioUnit: number;
  cantidad: number;
  stockActual: number;
  isOfferPrice?: boolean;
  imagenUrl?: string | null;
}
