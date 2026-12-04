import { NextResponse } from 'next/server';

function cleanEnv(raw?: string): string {
  if (!raw) return '';
  let val = raw.trim();
  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'"))
  ) {
    val = val.slice(1, -1).trim();
  }
  return val;
}

function normalizeUrl(raw: string): string {
  return cleanEnv(raw).replace(/\/+$/, '');
}

function decodeJwtRole(token: string): string | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return typeof payload?.role === 'string' ? payload.role : null;
  } catch {
    return null;
  }
}

function validatePublicKey(rawKey: string): { valid: boolean; securityBlocked?: boolean; error?: string } {
  const key = cleanEnv(rawKey);
  if (!key) {
    return { valid: false, error: 'Falta la clave pública NEXT_PUBLIC_SUPABASE_ANON_KEY.' };
  }
  if (key.includes('[TU_CLAVE') || key.includes('MY_')) {
    return {
      valid: false,
      error: 'La clave NEXT_PUBLIC_SUPABASE_ANON_KEY contiene un texto de ejemplo. Reemplazala por la clave real (sb_publishable_... o anon) desde Supabase → Project Settings → API Keys.',
    };
  }
  if (key.startsWith('sb_secret_') || key.toLowerCase().includes('service_role')) {
    return {
      valid: false,
      securityBlocked: true,
      error: 'Bloqueo de seguridad: se detectó una clave secreta (sb_secret_ / service_role) en la configuración pública de Supabase.',
    };
  }
  const jwtRole = decodeJwtRole(key);
  if (jwtRole && jwtRole !== 'anon') {
    return {
      valid: false,
      securityBlocked: true,
      error: `Bloqueo de seguridad: la clave JWT de Supabase tiene rol "${jwtRole}" y solo se permite "anon" o "sb_publishable_...".`,
    };
  }
  if (!key.startsWith('sb_publishable_') && !key.startsWith('eyJ')) {
    return {
      valid: false,
      error: 'Formato de clave pública de Supabase no reconocido (use sb_publishable_... o la clave anon).',
    };
  }
  return { valid: true };
}

function validateSupabaseUrl(rawUrl: string): { valid: boolean; isSupabaseHost?: boolean; error?: string } {
  const urlStr = normalizeUrl(rawUrl);
  if (!urlStr) {
    return { valid: false, error: 'Falta configurar NEXT_PUBLIC_SUPABASE_URL.' };
  }
  if (urlStr.includes('[ID_DE_TU_PROYECTO]') || urlStr.includes('MY_')) {
    return {
      valid: false,
      error: 'NEXT_PUBLIC_SUPABASE_URL contiene un valor de ejemplo. Pegá la Project URL real (https://tu-proyecto.supabase.co) desde Supabase → Project Settings → Data API.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(urlStr);
  } catch {
    return {
      valid: false,
      error: `La URL de Supabase ("${urlStr}") no es una URL válida. Debe tener el formato https://tu-proyecto.supabase.co`,
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      valid: false,
      error: 'La URL de Supabase debe comenzar con https://',
    };
  }

  const host = parsed.hostname.toLowerCase();
  const forbiddenAppHosts = [
    '.vercel.app',
    '.run.app',
    '.netlify.app',
    '.pages.dev',
    '.github.io',
    '.web.app',
    '.firebaseapp.com',
  ];

  if (forbiddenAppHosts.some((suffix) => host.endsWith(suffix))) {
    return {
      valid: false,
      isSupabaseHost: false,
      error: `La variable NEXT_PUBLIC_SUPABASE_URL apunta actualmente a la URL de tu app ("${urlStr}") en lugar de tu proyecto de Supabase. Corregila en Secrets usando la Project URL de Supabase (formato: https://tu-ref.supabase.co, en Supabase Dashboard → Project Settings → Data API / API).`,
    };
  }

  const isSupabaseHost = host.endsWith('.supabase.co') || host.endsWith('.supabase.in');
  return { valid: true, isSupabaseHost };
}

const FALLBACK_SUPABASE_PROJECT_URL = 'https://cufmoixmocozjkwmfnwq.supabase.co';

export async function GET() {
  const candidateUrls = [
    normalizeUrl(process.env.NEXT_PUBLIC_SUPABASE_URL || ''),
    normalizeUrl(process.env.SUPABASE_URL || ''),
  ].filter(Boolean);

  const anonKey = cleanEnv(
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || ''
  );

  if (!anonKey) {
    return NextResponse.json(
      {
        configured: false,
        error: 'Variable NEXT_PUBLIC_SUPABASE_ANON_KEY no configurada en el entorno.',
      },
      { status: 200 }
    );
  }

  // Preferir automáticamente cualquier candidato del entorno que sea un host real de Supabase (*.supabase.co)
  let selectedUrl = '';
  let urlValidation: { valid: boolean; isSupabaseHost?: boolean; error?: string } = {
    valid: false,
  };

  for (const candidate of candidateUrls) {
    const check = validateSupabaseUrl(candidate);
    if (check.valid && check.isSupabaseHost) {
      selectedUrl = candidate;
      urlValidation = check;
      break;
    }
    if (check.valid && !urlValidation.valid) {
      selectedUrl = candidate;
      urlValidation = check;
    }
  }

  // Respaldo con la Project URL confirmada por el usuario si la variable del entorno apunta a Vercel o está vacía
  if (!urlValidation.valid || !selectedUrl) {
    selectedUrl = FALLBACK_SUPABASE_PROJECT_URL;
    urlValidation = validateSupabaseUrl(selectedUrl);
  }

  if (!urlValidation.valid) {
    return NextResponse.json(
      {
        configured: false,
        invalidUrl: true,
        detectedUrl: selectedUrl,
        error: urlValidation.error,
      },
      { status: 200 }
    );
  }

  const keyCheck = validatePublicKey(anonKey);
  if (!keyCheck.valid) {
    return NextResponse.json(
      {
        configured: false,
        securityBlocked: Boolean(keyCheck.securityBlocked),
        error: keyCheck.error,
      },
      { status: keyCheck.securityBlocked ? 403 : 200 }
    );
  }

  return NextResponse.json({
    configured: true,
    url: selectedUrl,
    anonKey,
  });
}
