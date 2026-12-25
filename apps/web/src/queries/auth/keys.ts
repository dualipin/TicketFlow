/**
 * Domain-shaped query keys hierarchy for Auth and Usuarios.
 */
export const authKeys = {
  all: ['auth'] as const,
  operadores: () => [...authKeys.all, 'operadores'] as const,
  me: () => [...authKeys.all, 'me'] as const,
  usuarios: () => [...authKeys.all, 'usuarios'] as const,
};
