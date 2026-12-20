import { BadRequestError } from "./errors.ts";

export function throwOnValidationError<T>(
  result:
    | { success: true; data: T }
    | { success: false; error: { issues: Array<{ message: string }> } }
): void {
  if (!result.success) {
    const firstMessage =
      result.error.issues[0]?.message ?? "Datos de entrada inválidos";
    throw new BadRequestError(firstMessage, result.error.issues);
  }
}
