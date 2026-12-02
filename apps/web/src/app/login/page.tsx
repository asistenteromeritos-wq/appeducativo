
'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';

export default function LoginPage() {
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleLogin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    setError('');
    setLoading(true);

    try {
      // 1. Verificar las credenciales
      const { data, error: loginError } =
        await supabase.auth.signInWithPassword({
          email,
          password,
        });

      if (loginError || !data.user) {
        setError('Correo o contraseña incorrectos.');
        return;
      }

      // 2. Comprobar si es superadministrador
      const { data: isPlatformAdmin, error: platformError } =
        await supabase.rpc('is_platform_admin');

      if (platformError) {
        setError('No se pudo verificar tu tipo de cuenta.');
        await supabase.auth.signOut();
        return;
      }

      if (isPlatformAdmin) {
        router.replace('/dashboard');
        return;
      }

      // 3. Comprobar si es administrador institucional
      const { data: membership, error: membershipError } =
        await supabase
          .from('memberships')
          .select('id')
          .eq('user_id', data.user.id)
          .eq('role', 'administration')
          .eq('status', 'active')
          .limit(1)
          .maybeSingle();

      if (membershipError) {
        setError('No se pudo verificar tu acceso institucional.');
        await supabase.auth.signOut();
        return;
      }

      if (membership) {
        router.replace('/institucion');
        return;
      }

      // 4. Los demás usuarios utilizan la aplicación móvil
      await supabase.auth.signOut();

      setError(
        'Tu cuenta no tiene acceso al panel web. Utiliza la aplicación móvil.'
      );

    } catch {
      setError('Ocurrió un error inesperado. Inténtalo nuevamente.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-container">
      <section className="login-card">
        <div className="login-icon">🏫</div>

        <h1>Panel de administración</h1>
        <p className="subtitle">Sistema de Gestión Escolar</p>

        <form onSubmit={handleLogin}>
          <label htmlFor="email">Correo electrónico</label>

          <input
            id="email"
            type="email"
            placeholder="Ingrese su correo"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <label htmlFor="password">Contraseña</label>

          <input
            id="password"
            type="password"
            placeholder="Ingrese su contraseña"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          {error && (
            <p className="login-error">{error}</p>
          )}

          <button type="submit" disabled={loading}>
            {loading ? 'Verificando acceso...' : 'Iniciar sesión'}
          </button>
        </form>

        <p className="login-footer">
          Acceso exclusivo para personal autorizado.
        </p>
      </section>
    </main>
  );
}
