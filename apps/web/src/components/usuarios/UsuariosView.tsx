import React, { useState } from 'react';
import { toast } from 'sonner';
import {
  AlertCircle,
  KeyRound,
  Pencil,
  Plus,
  UserCheck,
  Users,
  UserX,
} from 'lucide-react';
import type { RolUsuario, Usuario } from '../../api/types.ts';
import { useAuth } from '../../lib/auth-context.tsx';
import { getRoleMeta, ROLE_OPTIONS } from '../../lib/roles.tsx';
import {
  useCreateUsuario,
  useUpdateUsuario,
  useUsuarios,
} from '../../queries/auth/index.ts';
import { Alert, AlertDescription, AlertTitle } from '../ui/alert.tsx';
import { Avatar, AvatarFallback } from '../ui/avatar.tsx';
import { Badge } from '../ui/badge.tsx';
import { Button } from '../ui/button.tsx';
import { Card, CardContent } from '../ui/card.tsx';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog.tsx';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '../ui/empty.tsx';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '../ui/field.tsx';
import { Input } from '../ui/input.tsx';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select.tsx';
import { Spinner } from '../ui/spinner.tsx';

export const UsuariosView: React.FC = () => {
  const { currentUser } = useAuth();
  const { data: usuarios = [], isLoading, error } = useUsuarios();
  const createMutation = useCreateUsuario();
  const updateMutation = useUpdateUsuario();

  const [actionError, setActionError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<Usuario | null>(null);

  const handleToggleActivo = async (usuario: Usuario) => {
    setActionError(null);
    const nextActivo = !usuario.activo;
    try {
      await updateMutation.mutateAsync({
        id: usuario.id,
        payload: { activo: nextActivo },
      });
      toast.success(
        nextActivo
          ? `Usuario "${usuario.nombre}" reactivado`
          : `Usuario "${usuario.nombre}" desactivado`
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'No se pudo actualizar el estado del usuario';
      setActionError(message);
      toast.error(message);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1 max-w-2xl">
          <h2 className="text-xl font-medium tracking-[-0.026em] text-foreground">
            Usuarios y Operadores
          </h2>
          <p className="text-sm text-muted-foreground">
            Administra los operadores de mostrador, técnicos y administradores, sus roles y PINs
            de acceso de 4 dígitos.
          </p>
        </div>

        <Button
          onClick={() => {
            setActionError(null);
            setCreateOpen(true);
          }}
          className="self-start sm:self-auto"
        >
          <Plus strokeWidth={1.75} data-icon="inline-start" />
          <span>Nuevo Usuario</span>
        </Button>
      </div>

      {actionError && (
        <Alert variant="destructive">
          <AlertCircle strokeWidth={1.75} className="size-4" />
          <AlertTitle>No se pudo completar la acción</AlertTitle>
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      )}

      {error && (
        <Alert variant="destructive">
          <AlertCircle strokeWidth={1.75} className="size-4" />
          <AlertTitle>Error al cargar usuarios</AlertTitle>
          <AlertDescription>
            {error instanceof Error ? error.message : 'Ocurrió un error inesperado.'}
          </AlertDescription>
        </Alert>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Spinner className="size-6 text-primary" />
        </div>
      ) : usuarios.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Users strokeWidth={1.75} className="size-4" />
            </EmptyMedia>
            <EmptyTitle>Sin usuarios registrados</EmptyTitle>
            <EmptyDescription>
              Crea el primer operador para habilitar el acceso por PIN al taller y mostrador.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <Card className="py-0">
          <CardContent className="p-0 divide-y divide-border">
            {usuarios.map((usuario) => {
              const isActive = Boolean(usuario.activo);
              const isSelf = currentUser?.id === usuario.id;
              const { icon: RoleIcon } = getRoleMeta(usuario.rol);

              return (
                <div
                  key={usuario.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar className="size-9 rounded-full bg-secondary border border-border text-sm font-medium text-foreground shrink-0">
                      <AvatarFallback>
                        {usuario.nombre.charAt(0).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>

                    <div className="flex flex-col gap-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-medium text-foreground">
                          {usuario.nombre}
                        </span>
                        {isSelf && (
                          <Badge variant="outline" className="text-xs">
                            Sesión actual
                          </Badge>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="secondary" className="gap-1">
                          <RoleIcon strokeWidth={1.75} className="size-3.5 text-muted-foreground" />
                          <span>{usuario.rol}</span>
                        </Badge>

                        <Badge variant={isActive ? 'outline' : 'destructive'}>
                          {isActive ? 'Activo' : 'Inactivo'}
                        </Badge>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 self-end sm:self-center">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setActionError(null);
                        setEditingUser(usuario);
                      }}
                    >
                      <Pencil strokeWidth={1.75} data-icon="inline-start" />
                      <span>Editar / PIN</span>
                    </Button>

                    <Button
                      variant={isActive ? 'ghost' : 'secondary'}
                      size="sm"
                      disabled={updateMutation.isPending}
                      onClick={() => void handleToggleActivo(usuario)}
                    >
                      {isActive ? (
                        <>
                          <UserX strokeWidth={1.75} data-icon="inline-start" />
                          <span>Desactivar</span>
                        </>
                      ) : (
                        <>
                          <UserCheck strokeWidth={1.75} data-icon="inline-start" />
                          <span>Reactivar</span>
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      <UsuarioFormDialog
        key={editingUser ? `edit-${editingUser.id}` : createOpen ? 'create' : 'closed'}
        open={createOpen || Boolean(editingUser)}
        usuario={editingUser}
        onOpenChange={(open) => {
          if (!open) {
            setCreateOpen(false);
            setEditingUser(null);
          }
        }}
        isPending={createMutation.isPending || updateMutation.isPending}
        onSubmit={async (values) => {
          if (editingUser) {
            await updateMutation.mutateAsync({ id: editingUser.id, payload: values });
            toast.success('Usuario actualizado');
            setEditingUser(null);
          } else {
            if (!values.pin) return;
            await createMutation.mutateAsync({
              nombre: values.nombre,
              rol: values.rol,
              pin: values.pin,
            });
            toast.success(`Usuario "${values.nombre}" creado`);
            setCreateOpen(false);
          }
        }}
      />
    </div>
  );
};

interface UsuarioFormDialogProps {
  open: boolean;
  usuario: Usuario | null;
  onOpenChange: (open: boolean) => void;
  isPending: boolean;
  onSubmit: (values: { nombre: string; rol: RolUsuario; pin?: string }) => Promise<void>;
}

const UsuarioFormDialog: React.FC<UsuarioFormDialogProps> = ({
  open,
  usuario,
  onOpenChange,
  isPending,
  onSubmit,
}) => {
  const isEdit = Boolean(usuario);
  const [nombre, setNombre] = useState(usuario?.nombre ?? '');
  const [rol, setRol] = useState<RolUsuario>(usuario?.rol ?? 'TECNICO');
  const [pin, setPin] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ nombre?: string; pin?: string }>({});

  const idPrefix = isEdit ? 'edit-usuario' : 'create-usuario';

  const reset = () => {
    setNombre(usuario?.nombre ?? '');
    setRol(usuario?.rol ?? 'TECNICO');
    setPin('');
    setFormError(null);
    setFieldErrors({});
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) reset();
    onOpenChange(nextOpen);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const errors: { nombre?: string; pin?: string } = {};
    if (!nombre.trim()) {
      errors.nombre = isEdit
        ? 'El nombre no puede estar vacío'
        : 'El nombre es obligatorio';
    }

    const trimmedPin = pin.trim();
    if (!isEdit && !/^\d{4}$/.test(trimmedPin)) {
      errors.pin = 'El PIN debe ser de exactamente 4 dígitos numéricos';
    } else if (isEdit && trimmedPin.length > 0 && !/^\d{4}$/.test(trimmedPin)) {
      errors.pin = 'El nuevo PIN debe ser de exactamente 4 dígitos numéricos';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    try {
      await onSubmit({
        nombre: nombre.trim(),
        rol,
        ...(trimmedPin.length > 0 ? { pin: trimmedPin } : {}),
      });
      if (!isEdit) reset();
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : isEdit
            ? 'Error al actualizar el usuario'
            : 'Error al crear el usuario'
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Editar Usuario' : 'Nuevo Usuario'}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? `Actualiza el nombre o rol de ${usuario?.nombre}. Opcionalmente ingresa un nuevo PIN de 4 dígitos para restablecer su acceso.`
              : 'Registra un operador con su rol y un PIN numérico de 4 dígitos para acceder al sistema.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-5">
          {formError && (
            <Alert variant="destructive">
              <AlertCircle strokeWidth={1.75} className="size-4" />
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          )}

          <FieldGroup className="gap-4">
            <Field data-invalid={Boolean(fieldErrors.nombre) || undefined}>
              <FieldLabel htmlFor={`${idPrefix}-nombre`}>Nombre</FieldLabel>
              <Input
                id={`${idPrefix}-nombre`}
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder={isEdit ? undefined : 'Ej. Laura Gómez'}
                aria-invalid={Boolean(fieldErrors.nombre) || undefined}
                autoFocus={!isEdit}
              />
              {fieldErrors.nombre && <FieldError>{fieldErrors.nombre}</FieldError>}
            </Field>

            <Field>
              <FieldLabel htmlFor={`${idPrefix}-rol`}>Rol</FieldLabel>
              <Select value={rol} onValueChange={(v) => v && setRol(v as RolUsuario)}>
                <SelectTrigger id={`${idPrefix}-rol`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ROLE_OPTIONS.map((r) => (
                    <SelectItem key={r.value} value={r.value}>
                      {r.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <Field data-invalid={Boolean(fieldErrors.pin) || undefined}>
              <FieldLabel htmlFor={`${idPrefix}-pin`}>
                {isEdit ? (
                  <>
                    <KeyRound strokeWidth={1.75} className="size-3.5" />
                    <span>Nuevo PIN (opcional)</span>
                  </>
                ) : (
                  'PIN de 4 dígitos'
                )}
              </FieldLabel>
              <Input
                id={`${idPrefix}-pin`}
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder={isEdit ? 'Dejar vacío para mantener actual' : '••••'}
                className="font-mono tracking-widest"
                aria-invalid={Boolean(fieldErrors.pin) || undefined}
              />
              {!isEdit && (
                <FieldDescription>
                  Solo 4 dígitos numéricos. Se almacenará cifrado con Argon2.
                </FieldDescription>
              )}
              {fieldErrors.pin && <FieldError>{fieldErrors.pin}</FieldError>}
            </Field>
          </FieldGroup>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              disabled={isPending}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending && <Spinner data-icon="inline-start" />}
              <span>{isEdit ? 'Guardar Cambios' : 'Crear Usuario'}</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
