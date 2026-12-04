import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const ADMIN_OWNER_EMAIL = 'zambrano.julio@gmail.com';
export const FALLBACK_SUPABASE_PROJECT_URL = 'https://cufmoixmocozjkwmfnwq.supabase.co';

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  matricula_ref: string | null;
  role: 'administrador' | 'profesional' | 'cliente';
  license_status: 'trial' | 'active' | 'expired';
  license_expires_at: string;
  created_at?: string;
  updated_at?: string;
}

export interface LicenseCodeRow {
  id: string;
  code: string;
  duration_days: number;
  status: 'available' | 'redeemed' | 'revoked';
  notes: string | null;
  created_by: string | null;
  redeemed_by: string | null;
  redeemed_email: string | null;
  redeemed_at: string | null;
  created_at: string;
}

export interface CloudProjectRow {
  id: string;
  user_id: string;
  client_project_id: string;
  title: string;
  propietario: string;
  profesional: string;
  catastro: string;
  superficie: string;
  estructura: string;
  file_url: string;
  file_name: string;
  file_type: 'pdf' | 'image';
  metadata?: Record<string, unknown>;
  created_at?: string;
  updated_at?: string;
}

export interface SupabaseInitResult {
  client: SupabaseClient | null;
  error: string | null;
  securityBlocked: boolean;
}

let cachedClient: SupabaseClient | null = null;
let cachedConfigKey = '';

function cleanEnvValue(raw: string): string {
  let val = raw.trim();
  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'"))
  ) {
    val = val.slice(1, -1).trim();
  }
  return val;
}

function validateBrowserSupabaseUrl(rawUrl: string): { valid: boolean; error?: string } {
  const urlStr = cleanEnvValue(rawUrl).replace(/\/+$/, '');
  if (!urlStr) {
    return { valid: false, error: 'Falta configurar NEXT_PUBLIC_SUPABASE_URL.' };
  }
  if (urlStr.includes('[ID_DE_TU_PROYECTO]') || urlStr.includes('MY_')) {
    return {
      valid: false,
      error: 'NEXT_PUBLIC_SUPABASE_URL contiene un texto de ejemplo. Pegá la Project URL real (https://tu-proyecto.supabase.co).',
    };
  }
  let parsed: URL;
  try {
    parsed = new URL(urlStr);
  } catch {
    return {
      valid: false,
      error: `La URL de Supabase ("${urlStr}") no tiene un formato válido.`,
    };
  }
  const host = parsed.hostname.toLowerCase();
  const forbiddenHosts = [
    '.vercel.app',
    '.run.app',
    '.netlify.app',
    '.pages.dev',
    '.github.io',
    '.web.app',
    '.firebaseapp.com',
  ];
  if (forbiddenHosts.some((suffix) => host.endsWith(suffix))) {
    return {
      valid: false,
      error: `NEXT_PUBLIC_SUPABASE_URL apunta a la URL de tu app ("${urlStr}") en lugar de tu proyecto de Supabase. Reemplazala en Secrets por https://TU_ID_PROYECTO.supabase.co (Supabase → Project Settings → Data API).`,
    };
  }
  return { valid: true };
}

function decodeJwtPayloadBrowser(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const jsonStr =
      typeof window !== 'undefined' && typeof window.atob === 'function'
        ? window.atob(padded)
        : Buffer.from(padded, 'base64').toString('utf8');
    return JSON.parse(jsonStr) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function validateBrowserSupabaseKey(rawKey: string): {
  valid: boolean;
  securityBlocked: boolean;
  error?: string;
} {
  const key = cleanEnvValue(rawKey);
  if (!key) {
    return {
      valid: false,
      securityBlocked: false,
      error: 'Falta configurar NEXT_PUBLIC_SUPABASE_ANON_KEY.',
    };
  }

  if (key.startsWith('sb_secret_') || key.toLowerCase().includes('service_role')) {
    return {
      valid: false,
      securityBlocked: true,
      error:
        'Bloqueo de seguridad en navegador: no se permite usar una clave secreta (sb_secret_ / service_role) en el cliente. Configurá la clave pública (sb_publishable_... o anon).',
    };
  }

  const jwtPayload = decodeJwtPayloadBrowser(key);
  if (jwtPayload && typeof jwtPayload.role === 'string' && jwtPayload.role !== 'anon') {
    return {
      valid: false,
      securityBlocked: true,
      error: `Bloqueo de seguridad en navegador: el token JWT tiene rol "${jwtPayload.role}". Solo se permite una clave pública "anon" o "sb_publishable_...".`,
    };
  }

  if (!key.startsWith('sb_publishable_') && !key.startsWith('eyJ')) {
    return {
      valid: false,
      securityBlocked: false,
      error: 'La clave pública de Supabase no tiene formato válido (sb_publishable_... o anon JWT).',
    };
  }

  return { valid: true, securityBlocked: false };
}

export function formatSupabaseAuthError(rawMessage: string): string {
  const msg = (rawMessage || '').trim();
  const lower = msg.toLowerCase();

  if (
    lower.includes('failed to fetch') ||
    lower.includes('load failed') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed')
  ) {
    return 'No se pudo conectar con el servidor de Supabase (Failed to fetch). Verificá que NEXT_PUBLIC_SUPABASE_URL sea tu Project URL real (https://TU_ID.supabase.co, no una URL de Vercel) y que tu proyecto en Supabase esté activo (no pausado).';
  }
  if (lower.includes('invalid login credentials')) {
    return 'Correo o contraseña incorrectos. Verificá tus credenciales.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Tu cuenta todavía requiere confirmar el correo electrónico. Revisá tu casilla o reenviá el enlace.';
  }
  if (lower.includes('user already registered')) {
    return 'Ese correo ya tiene una cuenta registrada. Probá con "Iniciar Sesión" o "¿Olvidaste tu contraseña?".';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Se alcanzó el límite temporal de solicitudes de Supabase Auth. Esperá unos minutos y volvé a intentarlo.';
  }
  return msg || 'Ocurrió un error al comunicarse con Supabase.';
}

export async function getBrowserSupabaseClient(): Promise<SupabaseInitResult> {
  if (cachedClient) {
    return { client: cachedClient, error: null, securityBlocked: false };
  }

  let url = cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '');
  let anonKey = cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '');

  // Si falta cualquiera o la URL inlined es inválida, consultar la ruta de servidor /api/supabase/config
  const inlinedUrlCheck = url ? validateBrowserSupabaseUrl(url) : { valid: false };
  if (!url || !anonKey || !inlinedUrlCheck.valid) {
    try {
      const res = await fetch('/api/supabase/config', { cache: 'no-store' });
      const data = await res.json();
      if (data?.securityBlocked) {
        return {
          client: null,
          error: data.error || 'Clave secreta de Supabase bloqueada por seguridad.',
          securityBlocked: true,
        };
      }
      if (data?.configured && data.url && data.anonKey) {
        url = cleanEnvValue(String(data.url)).replace(/\/+$/, '');
        anonKey = cleanEnvValue(String(data.anonKey));
      } else {
        return {
          client: null,
          error:
            data?.error ||
            'Configurá NEXT_PUBLIC_SUPABASE_URL (https://tu-proyecto.supabase.co) y NEXT_PUBLIC_SUPABASE_ANON_KEY para habilitar el acceso.',
          securityBlocked: false,
        };
      }
    } catch {
      return {
        client: null,
        error: 'No se pudo obtener la configuración pública de Supabase desde el servidor.',
        securityBlocked: false,
      };
    }
  }

  let urlCheck = validateBrowserSupabaseUrl(url);
  if (!urlCheck.valid && anonKey) {
    url = FALLBACK_SUPABASE_PROJECT_URL;
    urlCheck = validateBrowserSupabaseUrl(url);
  }
  if (!urlCheck.valid) {
    return {
      client: null,
      error: urlCheck.error || 'URL de Supabase inválida.',
      securityBlocked: false,
    };
  }

  const keyCheck = validateBrowserSupabaseKey(anonKey);
  if (!keyCheck.valid) {
    return {
      client: null,
      error: keyCheck.error || 'Clave pública de Supabase inválida.',
      securityBlocked: keyCheck.securityBlocked,
    };
  }

  const configKey = `${url}::${anonKey.slice(0, 18)}`;
  if (!cachedClient || cachedConfigKey !== configKey) {
    cachedClient = createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
    cachedConfigKey = configKey;
  }

  return { client: cachedClient, error: null, securityBlocked: false };
}

export function isUserAdmin(email?: string | null, profile?: UserProfile | null): boolean {
  const normalized = (email || profile?.email || '').trim().toLowerCase();
  if (normalized === ADMIN_OWNER_EMAIL) return true;
  return profile?.role === 'administrador';
}

export function getLicenseMetrics(profile: UserProfile | null, nowMs: number): {
  isAdmin: boolean;
  isExpired: boolean;
  daysRemaining: number;
  label: string;
} {
  if (!profile) {
    return { isAdmin: false, isExpired: false, daysRemaining: 15, label: 'Prueba 15 días' };
  }

  if (isUserAdmin(profile.email, profile)) {
    return { isAdmin: true, isExpired: false, daysRemaining: 9999, label: 'Administrador' };
  }

  const expiresMs = new Date(profile.license_expires_at).getTime();
  const diffMs = expiresMs - nowMs;
  const daysRemaining = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
  const isExpired = profile.license_status === 'expired' || Number.isNaN(expiresMs) || diffMs <= 0;

  if (isExpired) {
    return { isAdmin: false, isExpired: true, daysRemaining: 0, label: 'Licencia vencida' };
  }

  if (profile.license_status === 'trial') {
    return {
      isAdmin: false,
      isExpired: false,
      daysRemaining,
      label: `Prueba (${daysRemaining} d)`,
    };
  }

  return {
    isAdmin: false,
    isExpired: false,
    daysRemaining,
    label: `Activa (${daysRemaining} d)`,
  };
}

export function generateLicenseCodeString(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const segment = (len: number) => {
    let out = '';
    for (let i = 0; i < len; i += 1) {
      out += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    return out;
  };
  return `LIC-PRO-${segment(4)}-${segment(4)}`;
}
