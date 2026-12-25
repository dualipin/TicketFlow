import React, { useState, useEffect, useCallback } from 'react';
import { useOperadores } from '../../queries/auth/queries.ts';
import { useLogin } from '../../queries/auth/mutations.ts';
import { useAuth } from '../../lib/auth-context.tsx';
import type { OperadorPublico } from '../../api/types.ts';
import { Button } from '../ui/button.tsx';
import { Badge } from '../ui/badge.tsx';
import { Avatar, AvatarFallback } from '../ui/avatar.tsx';
import { Alert, AlertDescription } from '../ui/alert.tsx';
import { Spinner } from '../ui/spinner.tsx';
import { Card } from '../ui/card.tsx';
import {
  Lock,
  Shield,
  Wrench,
  Store,
  ArrowLeft,
  Check,
  AlertCircle,
  Delete,
} from 'lucide-react';
import { cn } from '../../lib/utils.ts';

const PIN_LENGTH = 4;

interface LockScreenProps {
  onSuccess?: () => void;
}

export const LockScreen: React.FC<LockScreenProps> = ({ onSuccess }) => {
  const { login } = useAuth();
  const {
    data: operadores = [],
    isLoading: isLoadingOperadores,
    error: operadoresError,
  } = useOperadores();
  const loginMutation = useLogin();

  const [selectedUser, setSelectedUser] = useState<OperadorPublico | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSelectUser = (user: OperadorPublico) => {
    setSelectedUser(user);
    setPinInput('');
    setErrorMessage(null);
  };

  const handleBackToUserList = () => {
    setSelectedUser(null);
    setPinInput('');
    setErrorMessage(null);
  };

  const isSubmitting = loginMutation.isPending;

  const handlePinSubmit = useCallback(
    async (pinToSubmit: string) => {
      if (!selectedUser || isSubmitting || pinToSubmit.length !== PIN_LENGTH) return;

      setErrorMessage(null);
      try {
        const response = await loginMutation.mutateAsync({
          usuarioId: selectedUser.id,
          pin: pinToSubmit,
        });
        login(response.user);
        onSuccess?.();
      } catch (err: unknown) {
        setErrorMessage(err instanceof Error ? err.message : 'Error al autenticar con PIN');
        setPinInput('');
      }
    },
    [selectedUser, isSubmitting, loginMutation, login, onSuccess]
  );

  const handleKeypadPress = useCallback(
    (digit: string) => {
      if (isSubmitting) return;
      if (pinInput.length < PIN_LENGTH) {
        const nextPin = pinInput + digit;
        setPinInput(nextPin);
        if (nextPin.length === PIN_LENGTH) {
          void handlePinSubmit(nextPin);
        }
      }
    },
    [isSubmitting, pinInput, handlePinSubmit]
  );

  const handleKeypadBackspace = useCallback(() => {
    if (isSubmitting) return;
    setPinInput((prev) => prev.slice(0, -1));
  }, [isSubmitting]);

  // Keyboard listener for desktop PIN typing
  useEffect(() => {
    if (!selectedUser) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }

      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handleKeypadPress(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleKeypadBackspace();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleBackToUserList();
      } else if (e.key === 'Enter' && pinInput.length === PIN_LENGTH) {
        e.preventDefault();
        void handlePinSubmit(pinInput);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedUser, pinInput, handleKeypadPress, handleKeypadBackspace, handlePinSubmit]);

  const getRoleBadge = (rol: string) => {
    switch (rol) {
      case 'ADMIN':
        return {
          label: 'Administrador',
          icon: <Shield strokeWidth={1.75} className="size-3" />,
        };
      case 'TECNICO':
        return {
          label: 'Técnico',
          icon: <Wrench strokeWidth={1.75} className="size-3" />,
        };
      case 'MOSTRADOR':
      default:
        return {
          label: 'Mostrador',
          icon: <Store strokeWidth={1.75} className="size-3" />,
        };
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-foreground/20 dark:bg-background/75 backdrop-blur-md p-4 duration-150 motion-safe:animate-in motion-safe:fade-in">
      <Card className="my-auto w-full max-w-lg p-6 sm:p-8 rounded-xl border border-border bg-popover backdrop-blur-xl shadow-none transition-colors duration-150">
        {/* Header de la Pantalla de Bloqueo */}
        <div className="text-center mb-6">
          <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-full bg-secondary border border-border text-foreground">
            <Lock strokeWidth={1.75} className="size-5" />
          </div>
          <h2 className="text-xl font-medium tracking-[-0.026em] text-foreground">
            {selectedUser ? `Hola, ${selectedUser.nombre}` : 'Estación de Trabajo'}
          </h2>
          <p className="text-sm text-muted-foreground mt-1 font-normal">
            {selectedUser
              ? 'Ingresa tu PIN de 4 dígitos para continuar'
              : 'Selecciona tu usuario para iniciar turno o sesión'}
          </p>
        </div>

        {/* Error Alert */}
        {errorMessage && (
          <Alert variant="destructive" className="mb-5">
            <AlertCircle className="size-4 shrink-0" />
            <AlertDescription className="font-medium text-sm">
              {errorMessage}
            </AlertDescription>
          </Alert>
        )}

        {/* PASO 1: Selección de Usuario */}
        {!selectedUser ? (
          <div>
            {isLoadingOperadores ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-muted-foreground">
                <Spinner className="size-6 text-primary" />
                <span className="text-sm">Cargando usuarios activos...</span>
              </div>
            ) : operadoresError ? (
              <div className="py-8 text-center text-sm text-destructive">
                Error al cargar usuarios. Verifica la conexión con el servidor.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[380px] overflow-y-auto p-1">
                {operadores.map((user) => {
                  const badge = getRoleBadge(user.rol);
                  return (
                    <button
                      key={user.id}
                      onClick={() => handleSelectUser(user)}
                      className="flex items-center gap-3.5 p-3.5 rounded-xl border border-border bg-card hover:border-foreground/40 text-left transition-all group focus:outline-none focus:ring-2 focus:ring-foreground/20"
                    >
                      <Avatar className="size-11 rounded-full flex items-center justify-center font-semibold text-sm border border-border bg-muted/60 text-foreground shrink-0 group-hover:scale-105 transition-transform">
                        <AvatarFallback>{user.nombre.charAt(0).toUpperCase()}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-sm text-foreground truncate group-hover:text-primary transition-colors">
                          {user.nombre}
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <Badge variant="secondary" className="gap-1 font-normal rounded-full">
                            {badge.icon}
                            {badge.label}
                          </Badge>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* PASO 2: Ingreso de PIN de 4 dígitos */
          <div>
            <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-accent/40 border border-border/60 mb-5">
              <div className="flex items-center gap-2.5 min-w-0">
                <Avatar className="size-9 rounded-lg flex items-center justify-center font-medium text-xs border border-border bg-secondary text-foreground shrink-0">
                  <AvatarFallback>{selectedUser.nombre.charAt(0).toUpperCase()}</AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <div className="font-semibold text-sm text-foreground truncate">
                    {selectedUser.nombre}
                  </div>
                  <div className="text-xs text-muted-foreground flex items-center gap-1">
                    {getRoleBadge(selectedUser.rol).label}
                  </div>
                </div>
              </div>

              <Button
                variant="ghost"
                size="sm"
                onClick={handleBackToUserList}
                disabled={isSubmitting}
                className="shrink-0 gap-1 text-xs text-muted-foreground hover:text-foreground"
              >
                <ArrowLeft data-icon="inline-start" />
                <span>Cambiar</span>
              </Button>
            </div>

            <div className="flex flex-col items-center">
              {/* Indicadores visuales de puntos (4 dígitos) */}
              <div className="flex items-center justify-center gap-3 my-4">
                {Array.from({ length: PIN_LENGTH }).map((_, i) => (
                  <div
                    key={i}
                    className={cn(
                      'size-3.5 rounded-full border transition-all duration-150',
                      i < pinInput.length
                        ? 'bg-primary border-primary scale-110'
                        : 'border-muted-foreground/30 bg-muted/20'
                    )}
                  />
                ))}
              </div>

              {/* Teclado táctil en pantalla (Grid 3x4) */}
              <div className="grid grid-cols-3 gap-2.5 w-full max-w-[280px] my-2">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                  <Button
                    key={digit}
                    type="button"
                    variant="outline"
                    disabled={isSubmitting}
                    onClick={() => handleKeypadPress(digit)}
                    className="h-13 text-lg font-normal rounded-full border-border bg-card hover:bg-muted/50 active:scale-[0.95]"
                  >
                    {digit}
                  </Button>
                ))}

                <Button
                  type="button"
                  variant="outline"
                  disabled={isSubmitting || pinInput.length === 0}
                  onClick={handleKeypadBackspace}
                  className="h-13 rounded-full border-border bg-card text-muted-foreground hover:text-foreground active:scale-[0.95]"
                  title="Borrar dígito"
                >
                  <Delete className="size-5" />
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  disabled={isSubmitting}
                  onClick={() => handleKeypadPress('0')}
                  className="h-13 text-lg font-normal rounded-full border-border bg-card hover:bg-muted/50 active:scale-[0.95]"
                >
                  0
                </Button>

                <Button
                  type="button"
                  disabled={isSubmitting || pinInput.length !== PIN_LENGTH}
                  onClick={() => void handlePinSubmit(pinInput)}
                  className="h-13 rounded-full font-normal active:scale-[0.95]"
                  title="Confirmar PIN"
                >
                  {isSubmitting ? <Spinner className="size-5" /> : <Check className="size-5" />}
                </Button>
              </div>

              <p className="text-xs text-center text-muted-foreground mt-3 font-normal">
                Puedes escribir directamente con el teclado numérico de tu PC
              </p>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
};
