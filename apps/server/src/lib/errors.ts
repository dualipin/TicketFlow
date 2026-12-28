export class AppError extends Error {
  public readonly statusCode: number;
  public readonly details?: unknown;

  constructor(message: string, statusCode = 500, details?: unknown) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.details = details;
    Error.captureStackTrace?.(this, this.constructor);
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Recurso no encontrado", details?: unknown) {
    super(message, 404, details);
  }
}

export class ConflictError extends AppError {
  constructor(message = "Conflicto con un recurso existente", details?: unknown) {
    super(message, 409, details);
  }
}

export class BadRequestError extends AppError {
  constructor(message = "Petición inválida", details?: unknown) {
    super(message, 400, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "No autorizado", details?: unknown) {
    super(message, 401, details);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "Acceso denegado", details?: unknown) {
    super(message, 403, details);
  }
}

export class TooManyRequestsError extends AppError {
  constructor(message = "Demasiados intentos", details?: unknown) {
    super(message, 429, details);
  }
}

export class PrinterError extends AppError {
  constructor(
    message = "Error al comunicarse con la impresora",
    statusCode: 502 | 503 = 502,
    details?: unknown
  ) {
    super(message, statusCode, details);
  }
}
