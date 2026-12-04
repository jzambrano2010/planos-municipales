'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ADMIN_OWNER_EMAIL,
  generateLicenseCodeString,
  type LicenseCodeRow,
  type UserProfile,
} from '@/lib/supabase';
import {
  Ban,
  CalendarPlus,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';

interface AdminLicensesPanelProps {
  supabase: SupabaseClient | null;
  currentUserId: string;
}

export default function AdminLicensesPanel({
  supabase,
  currentUserId,
}: AdminLicensesPanelProps) {
  const [profiles, setProfiles] = useState<UserProfile[]>([]);
  const [codes, setCodes] = useState<LicenseCodeRow[]>([]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [newCodeDuration, setNewCodeDuration] = useState<number>(60);
  const [newCodeNotes, setNewCodeNotes] = useState<string>('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [busyCodeId, setBusyCodeId] = useState<string | null>(null);

  const fetchAdminData = useCallback(async () => {
    if (!supabase) return { profiles: [] as UserProfile[], codes: [] as LicenseCodeRow[], error: 'Supabase no inicializado.' };

    const [profilesRes, codesRes] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at', { ascending: false }),
      supabase.from('license_codes').select('*').order('created_at', { ascending: false }),
    ]);

    if (profilesRes.error) {
      return {
        profiles: [] as UserProfile[],
        codes: [] as LicenseCodeRow[],
        error: `Error al leer usuarios (profiles): ${profilesRes.error.message}`,
      };
    }
    if (codesRes.error) {
      return {
        profiles: (profilesRes.data || []) as UserProfile[],
        codes: [] as LicenseCodeRow[],
        error: `Error al leer códigos (license_codes): ${codesRes.error.message}`,
      };
    }

    return {
      profiles: (profilesRes.data || []) as UserProfile[],
      codes: (codesRes.data || []) as LicenseCodeRow[],
      error: null as string | null,
    };
  }, [supabase]);

  const refreshAdminData = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    const result = await fetchAdminData();
    setProfiles(result.profiles);
    setCodes(result.codes);
    setNowMs(Date.now());
    if (result.error) {
      setErrorMessage(result.error);
    }
    setIsLoading(false);
  }, [fetchAdminData]);

  useEffect(() => {
    let cancelled = false;
    async function runInitialLoad() {
      const result = await fetchAdminData();
      if (cancelled) return;
      setProfiles(result.profiles);
      setCodes(result.codes);
      setNowMs(Date.now());
      if (result.error) {
        setErrorMessage(result.error);
      }
      setIsLoading(false);
    }
    void runInitialLoad();
    return () => {
      cancelled = true;
    };
  }, [fetchAdminData]);

  const handleGenerateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;

    setIsGenerating(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const code = generateLicenseCodeString();
      const safeDays = Math.max(1, Math.min(3650, Number(newCodeDuration) || 60));

      const { error } = await supabase.from('license_codes').insert({
        code,
        duration_days: safeDays,
        status: 'available',
        notes: newCodeNotes.trim(),
        created_by: currentUserId,
      });

      if (error) {
        setErrorMessage(`No se pudo generar el código: ${error.message}`);
        return;
      }

      setNewCodeNotes('');
      setStatusMessage(`Código ${code} generado por ${safeDays} días.`);
      await refreshAdminData();
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      window.setTimeout(() => setCopiedCode(null), 1800);
    } catch {
      setStatusMessage(`Código listo para copiar manualmente: ${code}`);
    }
  };

  const handleRevokeCode = async (codeRow: LicenseCodeRow) => {
    if (!supabase) return;
    setBusyCodeId(codeRow.id);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const { error } = await supabase
        .from('license_codes')
        .update({ status: 'revoked' })
        .eq('id', codeRow.id);
      if (error) {
        setErrorMessage(`Error al revocar código: ${error.message}`);
        return;
      }
      setStatusMessage(`Código ${codeRow.code} revocado.`);
      await refreshAdminData();
    } finally {
      setBusyCodeId(null);
    }
  };

  const handleActivate60Days = async (targetUser: UserProfile) => {
    if (!supabase) return;
    setBusyUserId(targetUser.id);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const currentMs = Date.now();
      const existingExpiry = new Date(targetUser.license_expires_at).getTime();
      const baseMs = Number.isNaN(existingExpiry) ? currentMs : Math.max(currentMs, existingExpiry);
      const nextExpiry = new Date(baseMs + 60 * 24 * 60 * 60 * 1000).toISOString();

      const { error } = await supabase
        .from('profiles')
        .update({
          license_status: 'active',
          license_expires_at: nextExpiry,
        })
        .eq('id', targetUser.id);

      if (error) {
        setErrorMessage(`No se pudo activar la licencia: ${error.message}`);
        return;
      }

      setStatusMessage(`Licencia de ${targetUser.email} activada/extendida por +60 días.`);
      await refreshAdminData();
    } finally {
      setBusyUserId(null);
    }
  };

  const handleExpireLicense = async (targetUser: UserProfile) => {
    if (!supabase) return;
    if (targetUser.email.toLowerCase() === ADMIN_OWNER_EMAIL) {
      setErrorMessage('No se puede vencer la licencia de la cuenta administradora principal.');
      return;
    }

    setBusyUserId(targetUser.id);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const pastIso = new Date(Date.now() - 60 * 1000).toISOString();
      const { error } = await supabase
        .from('profiles')
        .update({
          license_status: 'expired',
          license_expires_at: pastIso,
        })
        .eq('id', targetUser.id);

      if (error) {
        setErrorMessage(`No se pudo vencer la licencia: ${error.message}`);
        return;
      }

      setStatusMessage(`Licencia de ${targetUser.email} marcada como vencida.`);
      await refreshAdminData();
    } finally {
      setBusyUserId(null);
    }
  };

  const availableCodesCount = codes.filter((c) => c.status === 'available').length;
  const activeUsersCount = profiles.filter((p) => {
    if (p.role === 'administrador' || p.email.toLowerCase() === ADMIN_OWNER_EMAIL) return true;
    return p.license_status !== 'expired' && new Date(p.license_expires_at).getTime() > nowMs;
  }).length;

  return (
    <div className="space-y-6">
      {/* Encabezado y KPIs */}
      <div className="bg-white border-2 border-blue-600 rounded-2xl p-5 sm:p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-blue-700 text-white flex items-center justify-center shadow-sm">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-black text-blue-950 tracking-tight">
                Panel de Administración de Licencias y Usuarios
              </h2>
              <p className="text-xs text-slate-600 font-semibold">
                Generá códigos LIC-PRO-..., activá licencias por 60 días o vencé accesos en tiempo real.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void refreshAdminData()}
            disabled={isLoading}
            className="px-4 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-900 border border-blue-300 text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Actualizar datos</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-5">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <p className="text-[11px] font-bold uppercase text-slate-500">Usuarios Registrados</p>
            <p className="text-2xl font-black text-slate-950 font-mono mt-0.5">{profiles.length}</p>
          </div>
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
            <p className="text-[11px] font-bold uppercase text-emerald-700">Accesos Vigentes</p>
            <p className="text-2xl font-black text-emerald-950 font-mono mt-0.5">{activeUsersCount}</p>
          </div>
          <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200">
            <p className="text-[11px] font-bold uppercase text-sky-700">Códigos Disponibles</p>
            <p className="text-2xl font-black text-sky-950 font-mono mt-0.5">{availableCodesCount}</p>
          </div>
        </div>

        {errorMessage && (
          <div className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {statusMessage && (
          <div className="mt-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
            <span>{statusMessage}</span>
          </div>
        )}
      </div>

      {/* Generador de Códigos LIC-PRO-... */}
      <div className="bg-white border-2 border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="w-5 h-5 text-blue-700" />
          <h3 className="text-sm font-black text-slate-950">
            Generar Código de Licencia (LIC-PRO-...)
          </h3>
        </div>

        <form onSubmit={handleGenerateCode} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-3">
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Duración (días)
            </label>
            <input
              type="number"
              min={1}
              max={3650}
              value={newCodeDuration}
              onChange={(e) => setNewCodeDuration(Number(e.target.value))}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono font-bold text-slate-900"
            />
          </div>

          <div className="sm:col-span-6">
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Referencia / Cliente (opcional)
            </label>
            <input
              type="text"
              value={newCodeNotes}
              onChange={(e) => setNewCodeNotes(e.target.value)}
              placeholder="Ej: Estudio Arquitectura Pérez - Bimestre"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-medium text-slate-900"
            />
          </div>

          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={isGenerating}
              className="w-full py-2.5 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 transition shadow-md cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{isGenerating ? 'Generando...' : 'Generar Código'}</span>
            </button>
          </div>
        </form>

        {/* Tabla de Códigos */}
        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-100 text-slate-700 uppercase font-extrabold">
              <tr>
                <th className="px-4 py-3">Código</th>
                <th className="px-4 py-3">Días</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3">Referencia / Canje</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {codes.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-500 font-medium">
                    Todavía no generaste códigos de licencia.
                  </td>
                </tr>
              ) : (
                codes.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono font-extrabold text-slate-950">{row.code}</td>
                    <td className="px-4 py-3 font-mono font-bold text-slate-800">{row.duration_days} d</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-md font-extrabold text-[11px] ${
                          row.status === 'available'
                            ? 'bg-emerald-100 text-emerald-900'
                            : row.status === 'redeemed'
                              ? 'bg-blue-100 text-blue-900'
                              : 'bg-red-100 text-red-900'
                        }`}
                      >
                        {row.status === 'available'
                          ? 'Disponible'
                          : row.status === 'redeemed'
                            ? 'Canjeado'
                            : 'Revocado'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      <div>{row.notes || '—'}</div>
                      {row.redeemed_email && (
                        <div className="text-[11px] text-blue-800 font-semibold">
                          Usado por: {row.redeemed_email}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleCopyCode(row.code)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          {copiedCode === row.code ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-700" />
                              <span>Copiado</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copiar</span>
                            </>
                          )}
                        </button>
                        {row.status === 'available' && (
                          <button
                            type="button"
                            disabled={busyCodeId === row.id}
                            onClick={() => void handleRevokeCode(row)}
                            className="px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-800 font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            <span>Revocar</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Gestión de Usuarios y Licencias */}
      <div className="bg-white border-2 border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-2">
          <Users className="w-5 h-5 text-blue-700" />
          <h3 className="text-sm font-black text-slate-950">
            Cuentas Registradas y Control de Vigencia
          </h3>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-100 text-slate-700 uppercase font-extrabold">
              <tr>
                <th className="px-4 py-3">Usuario</th>
                <th className="px-4 py-3">Rol</th>
                <th className="px-4 py-3">Estado Licencia</th>
                <th className="px-4 py-3">Vencimiento</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {profiles.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-500 font-medium">
                    Sin usuarios registrados todavía.
                  </td>
                </tr>
              ) : (
                profiles.map((user) => {
                  const isOwner =
                    user.email.toLowerCase() === ADMIN_OWNER_EMAIL ||
                    user.role === 'administrador';
                  const isExpired =
                    !isOwner &&
                    (user.license_status === 'expired' ||
                      new Date(user.license_expires_at).getTime() <= nowMs);
                  const isBusy = busyUserId === user.id;

                  return (
                    <tr key={user.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="font-extrabold text-slate-950">
                          {user.full_name || 'Sin nombre'}
                        </div>
                        <div className="text-[11px] text-slate-600 font-mono">{user.email}</div>
                        {user.matricula_ref && (
                          <div className="text-[11px] text-sky-800 font-semibold">
                            Ref: {user.matricula_ref}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-md font-extrabold text-[11px] ${
                            isOwner
                              ? 'bg-blue-100 text-blue-900'
                              : 'bg-slate-100 text-slate-800'
                          }`}
                        >
                          {user.role}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-md font-extrabold text-[11px] ${
                            isOwner
                              ? 'bg-blue-100 text-blue-900'
                              : isExpired
                                ? 'bg-red-100 text-red-900'
                                : user.license_status === 'trial'
                                  ? 'bg-amber-100 text-amber-900'
                                  : 'bg-emerald-100 text-emerald-900'
                          }`}
                        >
                          {isOwner
                            ? 'Admin Permanente'
                            : isExpired
                              ? 'Vencida'
                              : user.license_status === 'trial'
                                ? 'Prueba 15 d'
                                : 'Activa'}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-slate-800">
                        {isOwner
                          ? 'Sin vencimiento'
                          : new Date(user.license_expires_at).toLocaleDateString('es-AR', {
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                            })}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {isOwner ? (
                          <span className="text-[11px] font-bold text-slate-400">
                            Cuenta principal
                          </span>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleActivate60Days(user)}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1 transition cursor-pointer"
                            >
                              <CalendarPlus className="w-3.5 h-3.5" />
                              <span>Activar +60 días</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleExpireLicense(user)}
                              className="px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 disabled:opacity-50 text-red-800 border border-red-200 font-bold inline-flex items-center gap-1 transition cursor-pointer"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span>Vencer</span>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
