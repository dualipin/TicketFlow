import { BrowserRouter, Routes, Route, Navigate } from 'react-router';
import { DashboardLayout } from './components/layout/DashboardLayout.tsx';
import { TallerView } from './components/tickets/TallerView.tsx';
import { PosTerminal } from './components/pos/PosTerminal.tsx';
import { VentasHistorial } from './components/pos/VentasHistorial.tsx';
import { CorteCajaView } from './components/corte-caja/CorteCajaView.tsx';
import { InventarioView } from './components/inventario/InventarioView.tsx';
import { UsuariosView } from './components/usuarios/UsuariosView.tsx';
import { ImpresionSettingsView } from './components/impresion/ImpresionSettingsView.tsx';
import { LockScreen } from './components/auth/LockScreen.tsx';
import { useAuth } from './lib/auth-context.tsx';
import { Spinner } from './components/ui/spinner.tsx';
import { Toaster } from './components/ui/sonner.tsx';

export function App() {
  const { currentUser, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Spinner className="size-6 text-primary" />
      </div>
    );
  }

  if (!currentUser) {
    return (
      <>
        <LockScreen />
        <Toaster position="bottom-right" />
      </>
    );
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<DashboardLayout />}>
          <Route path="/" element={<Navigate to="/taller" replace />} />
          <Route path="/taller" element={<TallerView />} />
          <Route path="/pos" element={<PosTerminal />} />
          <Route path="/pos/historial" element={<VentasHistorial />} />
          <Route path="/corte-caja" element={<CorteCajaView />} />
          <Route path="/inventario" element={<InventarioView />} />
          <Route
            path="/usuarios"
            element={
              currentUser.rol === 'ADMIN' ? (
                <UsuariosView />
              ) : (
                <Navigate to="/taller" replace />
              )
            }
          />
          <Route
            path="/impresion"
            element={
              currentUser.rol === 'ADMIN' ? (
                <ImpresionSettingsView />
              ) : (
                <Navigate to="/taller" replace />
              )
            }
          />
          <Route path="*" element={<Navigate to="/taller" replace />} />
        </Route>
      </Routes>

      {/* Sistema Global de Notificaciones (Sonner) */}
      <Toaster position="bottom-right" />
    </BrowserRouter>
  );
}

export default App;
