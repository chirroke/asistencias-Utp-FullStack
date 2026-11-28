import React, { createContext, useContext, useState, useEffect } from 'react';
import type { Usuario } from '../types';
import { ApiError, login as loginApi, verificarSesion } from '../services/api';

interface AuthContextType {
  user: Usuario | null;
  loading: boolean;
  login: (email: string, pass: string) => Promise<boolean>;
  logout: () => void;
  recargarPerfil: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<Usuario | null>(() => {
    try {
      const saved = localStorage.getItem('asistencia_user');
      return saved && localStorage.getItem('asistencia_token') ? JSON.parse(saved) : null;
    } catch {
      localStorage.removeItem('asistencia_user');
      return null;
    }
  });

  const [loading, setLoading] = useState(() => Boolean(user && localStorage.getItem('asistencia_token')));
  const [initialUser] = useState(user);
  const [retry, setRetry] = useState(0);
  const [connectionError, setConnectionError] = useState(false);

  useEffect(() => {
    let vigente = true;
    const token = localStorage.getItem('asistencia_token');
    if (!token || !initialUser) {
      return;
    }

    verificarSesion()
      .then((data) => {
        if (!vigente) return;
        if (data.usuario?.id !== initialUser.id) throw new ApiError('La sesión no corresponde al usuario guardado', 401);
        setConnectionError(false);
        setUser(data.usuario);
        localStorage.setItem('asistencia_user', JSON.stringify(data.usuario));
      })
      .catch((error) => {
        if (!vigente) return;
        if (!(error instanceof ApiError) || (error.status !== 401 && error.status !== 403)) {
          setConnectionError(true);
          return;
        }
        setConnectionError(false);
        setUser(null);
        localStorage.removeItem('asistencia_user');
        localStorage.removeItem('asistencia_token');
      })
      .finally(() => { if (vigente) setLoading(false); });

    return () => { vigente = false; };
  }, [initialUser, retry]);

  const login = async (email: string, pass: string): Promise<boolean> => {
    try {
      const data = await loginApi(email, pass);
      
      // Guardar usuario y token recibidos del backend
      if (data && data.usuario) {
        setUser(data.usuario);
        localStorage.setItem('asistencia_user', JSON.stringify(data.usuario));
        if (data.token) {
          localStorage.setItem('asistencia_token', data.token);
        }
        return true;
      }
      return false;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return false;
      throw new Error('No se pudo conectar con el servicio de acceso. Espera unos segundos y vuelve a intentarlo.', { cause: error });
    }
  };

  const logout = () => {
    setUser(null);
    localStorage.removeItem('asistencia_user');
    localStorage.removeItem('asistencia_token');
  };

  const recargarPerfil = async () => {
    const data = await verificarSesion();
    setUser(data.usuario);
    localStorage.setItem('asistencia_user', JSON.stringify(data.usuario));
  };

  if (connectionError) {
    return <main className="mx-auto max-w-md p-6">
      <h1 className="text-xl font-bold">No pudimos comprobar tu sesión</h1>
      <p className="my-3">Comprueba tu conexión y vuelve a intentarlo.</p>
      <button type="button" className="rounded-lg bg-slate-900 px-4 py-2 text-white" onClick={() => { setLoading(true); setConnectionError(false); setRetry(n => n + 1); }}>Reintentar conexión</button>
      <button type="button" className="ml-3 underline" onClick={() => { logout(); setConnectionError(false); }}>Cerrar sesión</button>
    </main>;
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, recargarPerfil }}>
      {children}
    </AuthContext.Provider>
  );
};

// Este hook se exporta junto al provider y se consume en múltiples rutas.
// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth debe ser usado dentro de AuthProvider');
  return context;
};
