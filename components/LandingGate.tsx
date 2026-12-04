'use client';

import React, { useRef, useState } from 'react';
import Image from 'next/image';
import type { SupabaseClient } from '@supabase/supabase-js';
import { formatSupabaseAuthError } from '@/lib/supabase';
import landingBgImg from '@/public/images/soluciones-ingenieria-bg.jpg';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  User,
  UserPlus,
  BadgeCheck,
  Phone,
  Instagram,
} from 'lucide-react';

interface LandingGateProps {
  supabase: SupabaseClient | null;
  configError: string | null;
  securityBlocked: boolean;
  onAuthSuccess: () => Promise<void>;
}

type AuthMode = 'login' | 'signup' | 'forgot';

const MARQUEE_PHRASE =
  'Analizá planos municipales aprobados, verificá superficies, estructura y cómputos técnicos de obra con precisión profesional.';

export default function LandingGate({
  supabase,
  configError,
  securityBlocked,
  onAuthSuccess,
}: LandingGateProps) {
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [matriculaRef, setMatriculaRef] = useState('');
  const [accountType, setAccountType] = useState<'profesional' | 'cliente'>('profesional');
  const [showPassword, setShowPassword] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [pendingConfirmationEmail, setPendingConfirmationEmail] = useState<string | null>(null);
  const [highlightAuthCard, setHighlightAuthCard] = useState(false);

  const authPanelRef = useRef<HTMLDivElement | null>(null);
  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const fullNameInputRef = useRef<HTMLInputElement | null>(null);

  const focusAuthPanel = (targetMode?: AuthMode) => {
    if (targetMode) {
      setAuthMode(targetMode);
      setErrorMessage(null);
      setSuccessMessage(null);
    }
    setHighlightAuthCard(true);
    authPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => {
      const effectiveMode = targetMode || authMode;
      if (effectiveMode === 'signup') {
        fullNameInputRef.current?.focus();
      } else {
        emailInputRef.current?.focus();
      }
    }, 280);
    window.setTimeout(() => setHighlightAuthCard(false), 1600);
  };

  const getRedirectUrl = () => {
    if (typeof window === 'undefined') return undefined;
    return `${window.location.origin}/`;
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!supabase) {
      setErrorMessage(configError || 'Servicio de autenticación Supabase no disponible.');
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setErrorMessage('Ingresá tu correo electrónico y contraseña.');
      return;
    }

    setIsSubmitting(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (error) {
        if (error.message.toLowerCase().includes('email not confirmed')) {
          setPendingConfirmationEmail(cleanEmail);
        }
        setErrorMessage(formatSupabaseAuthError(error.message));
        return;
      }

      await onAuthSuccess();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to fetch';
      setErrorMessage(formatSupabaseAuthError(msg));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!supabase) {
      setErrorMessage(configError || 'Servicio de autenticación Supabase no disponible.');
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanName = fullName.trim();
    const cleanMatricula = matriculaRef.trim();

    if (!cleanName) {
      setErrorMessage('Ingresá tu nombre completo para registrar la cuenta.');
      return;
    }
    if (!cleanEmail) {
      setErrorMessage('Ingresá un correo electrónico válido.');
      return;
    }
    if (password.length < 6) {
      setErrorMessage('La contraseña debe tener al menos 6 caracteres.');
      return;
    }

    setIsSubmitting(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          emailRedirectTo: getRedirectUrl(),
          data: {
            full_name: cleanName,
            matricula_ref: cleanMatricula,
            account_type: accountType,
          },
        },
      });

      if (error) {
        setErrorMessage(formatSupabaseAuthError(error.message));
        return;
      }

      if (data.session) {
        setSuccessMessage('Cuenta creada con 15 días de prueba gratuita. Ingresando...');
        await onAuthSuccess();
      } else {
        setPendingConfirmationEmail(cleanEmail);
        setSuccessMessage(
          'Cuenta pública creada con 15 días de prueba gratuita. Revisá tu correo para confirmar el acceso.'
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to fetch';
      setErrorMessage(formatSupabaseAuthError(msg));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendConfirmation = async () => {
    const targetEmail = (pendingConfirmationEmail || email).trim().toLowerCase();
    if (!supabase || !targetEmail) return;

    setIsResending(true);
    setErrorMessage(null);
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: targetEmail,
        options: {
          emailRedirectTo: getRedirectUrl(),
        },
      });
      if (error) {
        setErrorMessage(`No se pudo reenviar la confirmación: ${formatSupabaseAuthError(error.message)}`);
      } else {
        setSuccessMessage(`Correo de confirmación reenviado a ${targetEmail}.`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to fetch';
      setErrorMessage(formatSupabaseAuthError(msg));
    } finally {
      setIsResending(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!supabase) {
      setErrorMessage(configError || 'Servicio de autenticación Supabase no disponible.');
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      setErrorMessage('Ingresá el correo electrónico con el que te registraste.');
      return;
    }

    setIsSubmitting(true);
    try {
      const redirectTo =
        typeof window !== 'undefined' ? `${window.location.origin}/?type=recovery` : undefined;
      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo,
      });

      if (error) {
        setErrorMessage(formatSupabaseAuthError(error.message));
        return;
      }

      setSuccessMessage(
        `Enviamos un enlace de recuperación a ${cleanEmail}. Al abrirlo se desplegará automáticamente el cambio de contraseña.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to fetch';
      setErrorMessage(formatSupabaseAuthError(msg));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="landing-bands-canvas min-h-screen w-full relative flex flex-col justify-between pb-16">
      {/* 1) Imagen de fondo de pantalla solicitada por el usuario */}
      <div className="fixed inset-0 z-0 pointer-events-none select-none overflow-hidden">
        <Image
          src={landingBgImg}
          alt="Soluciones de Ingeniería — Julio Zambrano Ing. Civil y Especialista Ambiental MP 4097"
          fill
          priority
          sizes="100vw"
          referrerPolicy="no-referrer"
          className="object-cover object-center opacity-95"
        />
        {/* Velo sutil para asegurar lectura perfecta de la UI sobre el fondo */}
        <div className="absolute inset-0 bg-gradient-to-br from-white/55 via-sky-50/45 to-white/65" />
      </div>

      {/* 2) Fondo animado con bandas anchas celestes y blancas en diagonal (respetando prefers-reduced-motion) */}
      <div className="landing-bands-layer" aria-hidden="true" />

      {/* Encabezado superior compacto */}
      <header className="relative z-10 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 bg-white/90 backdrop-blur-md border border-sky-200 px-4 py-2 rounded-2xl shadow-sm">
          <div className="w-9 h-9 rounded-xl bg-sky-700 text-white flex items-center justify-center shadow-sm">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-extrabold text-slate-900 tracking-tight leading-none">
              Soluciones de Ingeniería
            </p>
            <p className="text-[11px] font-semibold text-sky-800 mt-0.5">
              Visor y Analizador de Planos Municipales
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => focusAuthPanel('login')}
            className="px-4 py-2 rounded-xl bg-white/95 hover:bg-sky-50 text-sky-900 border border-sky-300 text-xs font-bold transition shadow-sm cursor-pointer"
          >
            Iniciar Sesión
          </button>
          <button
            type="button"
            onClick={() => focusAuthPanel('signup')}
            className="px-4 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold transition shadow-md cursor-pointer"
          >
            Crear Cuenta
          </button>
        </div>
      </header>

      {/* Contenido central: Tarjeta destacada flotante + Panel Completar Registro / Acceso */}
      <main className="relative z-10 flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          {/* Columna izquierda: Tarjeta destacada con logo/marca en flotación vertical suave + botón Ingresar */}
          <section className="lg:col-span-7 space-y-6">
            <div className="brand-card-float bg-white/94 backdrop-blur-md border-2 border-sky-200 rounded-3xl p-5 sm:p-7 shadow-[0_24px_60px_-20px_rgba(2,132,199,0.28)]">
              <div className="relative w-full aspect-[16/9] rounded-2xl overflow-hidden border border-sky-100 bg-white shadow-inner">
                <Image
                  src={landingBgImg}
                  alt="Soluciones de Ingeniería — Julio Zambrano MP 4097"
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 55vw"
                  referrerPolicy="no-referrer"
                  className="object-contain bg-white"
                />
              </div>

              <div className="mt-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-t border-slate-100 pt-4">
                <div>
                  <h1 className="text-xl sm:text-2xl font-extrabold text-slate-950 tracking-tight leading-snug">
                    Análisis Técnico de Planos Aprobados
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-600 font-medium mt-1">
                    Cómputos métricos, estructura, balance de superficies y proyectos en la nube con 15 días de prueba gratuita.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-700 shrink-0">
                  <span className="inline-flex items-center gap-1.5 bg-sky-50 border border-sky-200 px-2.5 py-1 rounded-lg">
                    <Phone className="w-3.5 h-3.5 text-sky-700" />
                    3513-255398
                  </span>
                  <span className="inline-flex items-center gap-1.5 bg-sky-50 border border-sky-200 px-2.5 py-1 rounded-lg">
                    <Instagram className="w-3.5 h-3.5 text-sky-700" />
                    julio.a.zambrano
                  </span>
                </div>
              </div>
            </div>

            {/* Botón principal Ingresar bien visible */}
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => focusAuthPanel(authMode)}
                className="group inline-flex items-center justify-center gap-3 px-8 py-4 rounded-2xl bg-sky-700 hover:bg-sky-800 active:scale-[0.99] text-white text-base font-extrabold tracking-tight shadow-[0_14px_30px_-10px_rgba(3,105,161,0.55)] transition cursor-pointer"
              >
                <span>Ingresar</span>
                <ArrowRight className="w-5 h-5 transition-transform group-hover:translate-x-1" />
              </button>

              <div className="bg-white/90 backdrop-blur-sm border border-sky-200 rounded-2xl px-4 py-2.5 shadow-sm">
                <p className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  15 días de prueba sin costo
                </p>
                <p className="text-[11px] text-slate-600 font-medium">
                  Creá tu cuenta o iniciá sesión para habilitar la plataforma.
                </p>
              </div>
            </div>
          </section>

          {/* Columna derecha: Panel Completar Registro / Acceso (Supabase Auth) */}
          <section className="lg:col-span-5">
            <div
              ref={authPanelRef}
              className={`bg-white/95 backdrop-blur-md rounded-3xl border-2 p-6 sm:p-7 shadow-[0_24px_60px_-22px_rgba(15,23,42,0.22)] transition-all duration-300 ${
                highlightAuthCard
                  ? 'border-sky-500 ring-4 ring-sky-300/60 scale-[1.01]'
                  : 'border-sky-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-100">
                <div>
                  <h2 className="text-lg font-extrabold text-slate-950 tracking-tight">
                    Completar Registro / Acceso
                  </h2>
                  <p className="text-xs text-slate-600 font-medium mt-0.5">
                    Acceso seguro sincronizado en la nube
                  </p>
                </div>
                <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-800 flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
              </div>

              {/* Alerta de configuración o bloqueo de seguridad */}
              {configError && (
                <div
                  className={`mt-4 p-3.5 rounded-xl border text-xs font-semibold flex items-start gap-2.5 ${
                    securityBlocked
                      ? 'bg-red-50 border-red-300 text-red-900'
                      : 'bg-amber-50 border-amber-300 text-amber-900'
                  }`}
                >
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">
                      {securityBlocked ? 'Clave secreta bloqueada en el cliente' : 'Configuración pendiente'}
                    </p>
                    <p className="mt-0.5 font-medium">{configError}</p>
                  </div>
                </div>
              )}

              {/* Selector de modo: Iniciar Sesión / Crear Cuenta Pública */}
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl mt-5">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setErrorMessage(null);
                    setSuccessMessage(null);
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                    authMode === 'login'
                      ? 'bg-white text-sky-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Iniciar Sesión
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('signup');
                    setErrorMessage(null);
                    setSuccessMessage(null);
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                    authMode === 'signup'
                      ? 'bg-white text-sky-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Crear Cuenta Pública
                </button>
              </div>

              {/* Mensajes de error / éxito */}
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

              {/* Formulario: INICIAR SESIÓN */}
              {authMode === 'login' && (
                <form onSubmit={handleLogin} className="mt-5 space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1.5">
                      Correo electrónico
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        ref={emailInputRef}
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="profesional@estudio.com"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-sky-600 focus:ring-2 focus:ring-sky-200 outline-none text-sm font-medium text-slate-900 bg-white"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-bold text-slate-800">
                        Contraseña
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode('forgot');
                          setErrorMessage(null);
                          setSuccessMessage(null);
                        }}
                        className="text-[11px] font-bold text-sky-700 hover:text-sky-900 hover:underline cursor-pointer"
                      >
                        ¿Olvidaste tu contraseña?
                      </button>
                    </div>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-300 focus:border-sky-600 focus:ring-2 focus:ring-sky-200 outline-none text-sm font-medium text-slate-900 bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                        aria-label="Mostrar u ocultar contraseña"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting || !supabase}
                    className="w-full py-3 rounded-xl bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white text-sm font-extrabold flex items-center justify-center gap-2 transition shadow-md cursor-pointer"
                  >
                    {isSubmitting ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Validando acceso...</span>
                      </>
                    ) : (
                      <>
                        <span>Iniciar Sesión</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </form>
              )}

              {/* Formulario: CREAR CUENTA PÚBLICA */}
              {authMode === 'signup' && (
                <form onSubmit={handleSignUp} className="mt-5 space-y-3.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1">
                      Nombre completo *
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        ref={fullNameInputRef}
                        type="text"
                        required
                        autoComplete="name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Ing. / Arq. Nombre y Apellido"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-sky-600 focus:ring-2 focus:ring-sky-200 outline-none text-sm font-medium text-slate-900 bg-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-800 mb-1">
                        Matrícula / Referencia (opcional)
                      </label>
                      <div className="relative">
                        <BadgeCheck className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={matriculaRef}
                          onChange={(e) => setMatriculaRef(e.target.value)}
                          placeholder="Ej: MP 4097"
                          className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 focus:border-sky-600 focus:ring-2 focus:ring-sky-200 outline-none text-xs font-medium text-slate-900 bg-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-800 mb-1">
                        Perfil de uso
                      </label>
                      <select
                        value={accountType}
                        onChange={(e) =>
                          setAccountType(e.target.value as 'profesional' | 'cliente')
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-sky-600 focus:ring-2 focus:ring-sky-200 outline-none text-xs font-bold text-slate-900 bg-white"
                      >
                        <option value="profesional">Profesional / Estudio</option>
                        <option value="cliente">Cliente / Propietario</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1">
                      Correo electrónico *
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="correo@dominio.com"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-sky-600 focus:ring-2 focus:ring-sky-200 outline-none text-sm font-medium text-slate-900 bg-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1">
                      Contraseña * (mínimo 6 caracteres)
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Creá una contraseña segura"
                        className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-300 focus:border-sky-600 focus:ring-2 focus:ring-sky-200 outline-none text-sm font-medium text-slate-900 bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                        aria-label="Mostrar u ocultar contraseña"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting || !supabase}
                    className="w-full py-3 rounded-xl bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white text-sm font-extrabold flex items-center justify-center gap-2 transition shadow-md cursor-pointer"
                  >
                    {isSubmitting ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Registrando cuenta...</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-4 h-4" />
                        <span>Crear Cuenta (15 días gratis)</span>
                      </>
                    )}
                  </button>
                </form>
              )}

              {/* Formulario: RECUPERAR CONTRASEÑA */}
              {authMode === 'forgot' && (
                <form onSubmit={handleResetPassword} className="mt-5 space-y-4">
                  <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-950 font-medium">
                    Ingresá tu correo y te enviaremos un enlace de recuperación para establecer una nueva contraseña.
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1.5">
                      Correo electrónico registrado
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        ref={emailInputRef}
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="profesional@estudio.com"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-sky-600 focus:ring-2 focus:ring-sky-200 outline-none text-sm font-medium text-slate-900 bg-white"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting || !supabase}
                    className="w-full py-3 rounded-xl bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white text-sm font-extrabold flex items-center justify-center gap-2 transition shadow-md cursor-pointer"
                  >
                    {isSubmitting ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Enviando enlace...</span>
                      </>
                    ) : (
                      <>
                        <Mail className="w-4 h-4" />
                        <span>Enviar enlace de recuperación</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('login');
                      setErrorMessage(null);
                      setSuccessMessage(null);
                    }}
                    className="w-full py-2 text-xs font-bold text-slate-600 hover:text-sky-800 transition cursor-pointer"
                  >
                    Volver a Iniciar Sesión
                  </button>
                </form>
              )}

              {/* Reenvío de confirmación de correo si aplica */}
              {pendingConfirmationEmail && (
                <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-600">
                    ¿No llegó el correo de confirmación?
                  </span>
                  <button
                    type="button"
                    onClick={handleResendConfirmation}
                    disabled={isResending}
                    className="text-xs font-extrabold text-sky-700 hover:text-sky-900 hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    {isResending ? 'Reenviando...' : 'Reenviar confirmación'}
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>
      </main>

      {/* Barra inferior fija con frase corta en movimiento infinito de derecha a izquierda (Arial 14 pt) */}
      <footer
        className="fixed bottom-0 inset-x-0 z-30 bg-sky-950/95 text-white border-t-2 border-sky-400 py-2.5 overflow-hidden shadow-lg"
        aria-label="Objetivo de la aplicación"
      >
        <div className="marquee-track marquee-arial-14pt">
          <div className="flex items-center shrink-0">
            <span className="px-10 whitespace-nowrap">{MARQUEE_PHRASE}</span>
            <span className="text-sky-300 px-2" aria-hidden="true">
              •
            </span>
            <span className="px-10 whitespace-nowrap">{MARQUEE_PHRASE}</span>
            <span className="text-sky-300 px-2" aria-hidden="true">
              •
            </span>
          </div>
          <div className="flex items-center shrink-0" aria-hidden="true">
            <span className="px-10 whitespace-nowrap">{MARQUEE_PHRASE}</span>
            <span className="text-sky-300 px-2">•</span>
            <span className="px-10 whitespace-nowrap">{MARQUEE_PHRASE}</span>
            <span className="text-sky-300 px-2">•</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
