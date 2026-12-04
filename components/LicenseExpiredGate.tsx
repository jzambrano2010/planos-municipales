'use client';

import React, { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { UserProfile } from '@/lib/supabase';
import {
  CheckCircle2,
  KeyRound,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';

interface LicenseExpiredGateProps {
  supabase: SupabaseClient | null;
  profile: UserProfile | null;
  mode: 'blocking' | 'modal';
  onRedeemed: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onClose?: () => void;
}

export default function LicenseExpiredGate({
  supabase,
  profile,
  mode,
  onRedeemed,
  onSignOut,
  onClose,
}: LicenseExpiredGateProps) {
  const [codeInput, setCodeInput] = useState('');
  const [isRedeeming, setIsRedeeming] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!supabase) {
      setErrorMessage('Conexión con Supabase no disponible.');
      return;
    }

    const cleanCode = codeInput.trim().toUpperCase();
    if (!cleanCode) {
      setErrorMessage('Ingresá un código de licencia (ej: LIC-PRO-XXXX-XXXX).');
      return;
    }

    setIsRedeeming(true);
    try {
      const { data, error } = await supabase.rpc('redeem_license_code', {
        p_code: cleanCode,
      });

      if (error) {
        setErrorMessage(
          `No se pudo validar el código: ${error.message}. Verificá que el script SQL de Supabase esté ejecutado.`
        );
        return;
      }

      const payload = data as { ok?: boolean; message?: string } | null;
      if (!payload?.ok) {
        setErrorMessage(payload?.message || 'Código inválido o ya utilizado.');
        return;
      }

      setSuccessMessage(payload.message || 'Licencia activada correctamente.');
      setCodeInput('');
      await onRedeemed();
      if (mode === 'modal' && onClose) {
        window.setTimeout(() => onClose(), 1000);
      }
    } finally {
      setIsRedeeming(false);
    }
  };

  const formattedExpiry = profile?.license_expires_at
    ? new Date(profile.license_expires_at).toLocaleDateString('es-AR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    : 'Sin fecha';

  const cardContent = (
    <div className="w-full max-w-lg bg-white rounded-3xl border-2 border-sky-300 shadow-2xl p-6 sm:p-8 relative">
      {mode === 'modal' && onClose && (
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer"
          aria-label="Cerrar ventana"
        >
          <X className="w-4 h-4" />
        </button>
      )}

      <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
        <div
          className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
            mode === 'blocking'
              ? 'bg-amber-100 text-amber-800'
              : 'bg-sky-100 text-sky-800'
          }`}
        >
          {mode === 'blocking' ? (
            <ShieldAlert className="w-6 h-6" />
          ) : (
            <ShieldCheck className="w-6 h-6" />
          )}
        </div>
        <div>
          <h2 className="text-lg font-extrabold text-slate-950 tracking-tight">
            {mode === 'blocking'
              ? 'Período de Licencia Finalizado'
              : 'Activar o Renovar Licencia'}
          </h2>
          <p className="text-xs text-slate-600 font-medium">
            Cuenta: {profile?.email || 'Usuario autenticado'} · Vencimiento: {formattedExpiry}
          </p>
        </div>
      </div>

      <p className="mt-4 text-xs sm:text-sm text-slate-700 font-medium leading-relaxed">
        {mode === 'blocking'
          ? 'Tu período de prueba gratuita de 15 días o licencia activa venció. Ingresá un código de licencia provisto por el administrador para habilitar 60 días adicionales.'
          : 'Ingresá un código de licencia LIC-PRO-... para sumar días de acceso habilitado a tu cuenta.'}
      </p>

      {errorMessage && (
        <div className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      {successMessage && (
        <div className="mt-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
          <span>{successMessage}</span>
        </div>
      )}

      <form onSubmit={handleRedeem} className="mt-5 space-y-4">
        <div>
          <label className="block text-xs font-bold text-slate-800 mb-1.5">
            Código de Licencia
          </label>
          <div className="relative">
            <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              required
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
              placeholder="LIC-PRO-XXXX-XXXX"
              className="w-full pl-10 pr-3.5 py-3 rounded-xl border-2 border-slate-300 focus:border-sky-600 focus:ring-2 focus:ring-sky-200 outline-none text-sm font-mono font-bold tracking-wider text-slate-900 uppercase"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={isRedeeming}
            className="flex-1 py-3 px-4 rounded-xl bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white text-sm font-extrabold flex items-center justify-center gap-2 transition shadow-md cursor-pointer"
          >
            {isRedeeming ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Activando...</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4" />
                <span>Activar Licencia</span>
              </>
            )}
          </button>

          {mode === 'blocking' && (
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="px-4 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Salir</span>
            </button>
          )}
        </div>
      </form>
    </div>
  );

  if (mode === 'modal') {
    return (
      <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4">
        {cardContent}
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-slate-100 flex items-center justify-center p-4">
      {cardContent}
    </div>
  );
}
