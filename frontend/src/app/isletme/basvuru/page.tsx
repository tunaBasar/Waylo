'use client';

import { useAuth } from '@/lib/auth';
import { Spinner } from '@/components/SurfaceShell';
import { Wizard } from './Wizard';

/** Application wizard. Login is required: AuthProvider sends a visitor to /login?next=/isletme/basvuru. */
export default function ApplicationPage() {
  const { user, loading } = useAuth();
  if (loading || !user) return <Spinner />;
  if (user.role === 'ADMIN') {
    return (
      <div className="mx-auto max-w-2xl px-5 py-12">
        <h1 className="font-display text-3xl text-on-surface">Yönetici hesabıyla başvuru yapılamaz</h1>
        <p className="mt-3 text-on-surface-variant">İşletme başvurusu için bir kullanıcı hesabıyla giriş yapın.</p>
      </div>
    );
  }
  return <Wizard />;
}
