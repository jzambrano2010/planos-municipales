'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import BlueprintViewer from '@/components/BlueprintViewer';
import BlueprintDataSummary from '@/components/BlueprintDataSummary';
import AIBlueprintAssistant from '@/components/AIBlueprintAssistant';
import PortalDeCarga from '@/components/PortalDeCarga';
import ApiKeyModal from '@/components/ApiKeyModal';
import NewProjectModal, { ProjectData } from '@/components/NewProjectModal';
import LandingGate from '@/components/LandingGate';
import PasswordRecoveryModal from '@/components/PasswordRecoveryModal';
import LicenseExpiredGate from '@/components/LicenseExpiredGate';
import AdminLicensesPanel from '@/components/AdminLicensesPanel';
import {
  ADMIN_OWNER_EMAIL,
  getBrowserSupabaseClient,
  getLicenseMetrics,
  isUserAdmin,
  type CloudProjectRow,
  type UserProfile,
} from '@/lib/supabase';
import { generateProjectPDF } from '@/lib/pdfGenerator';
import {
  Building2,
  ShieldCheck,
  Award,
  Printer,
  Sparkles,
  Ruler,
  Layers,
  HardHat,
  Key,
  FileDown,
  Eye,
  FolderOpen,
  Calculator,
  LogOut,
  Shield,
  RefreshCw,
  Cloud,
} from 'lucide-react';

const DEFAULT_PROJECT: ProjectData = {
  id: 'default',
  title: 'Plano Calle Davos N° 753',
  propietario: 'Elías Tomás Monte (DNI 42.338.065)',
  profesional: 'Ing. Civil Julio A. Zambrano (MP 4097)',
  catastro: 'CIRC 01 | SECC 09 | MZA 052 | PARC 001',
  superficie: '236.89 m² cubiertos / 10.66 m² semicubiertos (Total: 247.55 m²)',
  estructura:
    'Fundaciones compuestas Z1/Z2/B1, 28 columnas PB, 24 columnas PA, losas L1-L8 (h=17cm). Contrapiso PB 10cm, Carpeta PA 3cm.',
  fileUrl: '/assets/aistudio/plano_aprobado_municipal_87bd728a.pdf',
  fileName: 'plano_aprobado_municipal_87bd728a.pdf',
  fileType: 'pdf',
};

function hasRecoveryInUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const searchParams = new URLSearchParams(window.location.search);
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  return (
    searchParams.get('type') === 'recovery' ||
    hashParams.get('type') === 'recovery'
  );
}

export default function Home() {
  const [supabase, setSupabase] = useState<SupabaseClient | null>(null);
  const [supabaseError, setSupabaseError] = useState<string | null>(null);
  const [securityBlocked, setSecurityBlocked] = useState<boolean>(false);

  const [authReady, setAuthReady] = useState<boolean>(false);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [isPasswordRecoveryOpen, setIsPasswordRecoveryOpen] = useState<boolean>(() =>
    hasRecoveryInUrl()
  );
  const [isLicenseModalOpen, setIsLicenseModalOpen] = useState<boolean>(false);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<'idle' | 'syncing' | 'synced'>('idle');

  const [activeMainTab, setActiveMainTab] = useState<
    'portal' | 'visual' | 'desglose' | 'inteligencia' | 'costos' | 'admin'
  >('visual');

  const [customApiKey, setCustomApiKey] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('gemini_custom_api_key') || '';
    }
    return '';
  });
  const [isApiKeyModalOpen, setIsApiKeyModalOpen] = useState<boolean>(false);
  const [isNewProjectModalOpen, setIsNewProjectModalOpen] = useState<boolean>(false);

  const [projects, setProjects] = useState<ProjectData[]>([DEFAULT_PROJECT]);
  const [activeProjectId, setActiveProjectId] = useState<string>('default');

  const loadUserProfileAndProjects = useCallback(
    async (client: SupabaseClient, activeSession: Session) => {
      const user = activeSession.user;
      const normalizedEmail = (user.email || '').trim().toLowerCase();

      // 1) Cargar perfil y estado de licencia
      const { data: profileData, error: profileError } = await client
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();

      if (!profileError && profileData) {
        setProfile(profileData as UserProfile);
      } else {
        // Fallback seguro si el trigger/tabla aún no se ejecutó
        const isOwner = normalizedEmail === ADMIN_OWNER_EMAIL;
        const fallbackExpiry = new Date(
          Date.now() + (isOwner ? 3650 : 15) * 24 * 60 * 60 * 1000
        ).toISOString();
        setProfile({
          id: user.id,
          email: normalizedEmail,
          full_name:
            (user.user_metadata?.full_name as string) ||
            normalizedEmail.split('@')[0] ||
            'Usuario',
          matricula_ref: (user.user_metadata?.matricula_ref as string) || '',
          role: isOwner ? 'administrador' : 'profesional',
          license_status: isOwner ? 'active' : 'trial',
          license_expires_at: fallbackExpiry,
        });
      }
      setNowMs(Date.now());

      // 2) Sincronizar proyectos del usuario desde la nube
      setCloudSyncStatus('syncing');
      const { data: cloudRows, error: cloudErr } = await client
        .from('projects')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (!cloudErr && Array.isArray(cloudRows) && cloudRows.length > 0) {
        const mapped: ProjectData[] = (cloudRows as CloudProjectRow[]).map((row) => ({
          id: row.client_project_id,
          title: row.title,
          propietario: row.propietario,
          profesional: row.profesional,
          catastro: row.catastro,
          superficie: row.superficie,
          estructura: row.estructura,
          fileUrl: row.file_url || DEFAULT_PROJECT.fileUrl,
          fileName: row.file_name || DEFAULT_PROJECT.fileName,
          fileType: row.file_type === 'image' ? 'image' : 'pdf',
        }));

        const hasDefault = mapped.some((p) => p.id === 'default');
        const combined = hasDefault ? mapped : [...mapped, DEFAULT_PROJECT];
        setProjects(combined);
        setActiveProjectId(combined[0].id);
        setCloudSyncStatus('synced');
      } else {
        setProjects([DEFAULT_PROJECT]);
        setActiveProjectId('default');
        setCloudSyncStatus('idle');
      }
    },
    []
  );

  useEffect(() => {
    let isMounted = true;
    let unsubscribe: (() => void) | null = null;

    async function initSupabase() {
      const result = await getBrowserSupabaseClient();
      if (!isMounted) return;

      if (!result.client) {
        setSupabase(null);
        setSupabaseError(result.error);
        setSecurityBlocked(result.securityBlocked);
        setAuthReady(true);
        return;
      }

      const client = result.client;
      setSupabase(client);
      setSupabaseError(null);
      setSecurityBlocked(false);

      const { data: sessionData } = await client.auth.getSession();
      if (!isMounted) return;

      const currentSession = sessionData.session;
      setSession(currentSession);
      if (currentSession) {
        await loadUserProfileAndProjects(client, currentSession);
      }
      setAuthReady(true);

      const {
        data: { subscription },
      } = client.auth.onAuthStateChange((event, nextSession) => {
        if (!isMounted) return;

        if (event === 'PASSWORD_RECOVERY') {
          setIsPasswordRecoveryOpen(true);
        }

        setSession(nextSession);

        if (nextSession) {
          void loadUserProfileAndProjects(client, nextSession);
        } else {
          setProfile(null);
          setProjects([DEFAULT_PROJECT]);
          setActiveProjectId('default');
          setActiveMainTab('visual');
          setCloudSyncStatus('idle');
        }
      });

      unsubscribe = () => subscription.unsubscribe();
    }

    void initSupabase();

    return () => {
      isMounted = false;
      if (unsubscribe) unsubscribe();
    };
  }, [loadUserProfileAndProjects]);

  const handleRefreshAuthState = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase.auth.getSession();
    setSession(data.session);
    if (data.session) {
      await loadUserProfileAndProjects(supabase, data.session);
    }
  }, [supabase, loadUserProfileAndProjects]);

  const handleSignOut = async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setProfile(null);
    setProjects([DEFAULT_PROJECT]);
    setActiveProjectId('default');
    setActiveMainTab('visual');
    setIsLicenseModalOpen(false);
    setIsPasswordRecoveryOpen(false);
  };

  const handleSaveApiKey = (key: string) => {
    setCustomApiKey(key);
    if (typeof window !== 'undefined') {
      if (key) {
        localStorage.setItem('gemini_custom_api_key', key);
      } else {
        localStorage.removeItem('gemini_custom_api_key');
      }
    }
  };

  const syncProjectToCloud = async (project: ProjectData) => {
    if (!supabase || !session) return;
    setCloudSyncStatus('syncing');
    const safeFileUrl = project.fileUrl.startsWith('blob:')
      ? DEFAULT_PROJECT.fileUrl
      : project.fileUrl;

    const { error } = await supabase.from('projects').upsert(
      {
        user_id: session.user.id,
        client_project_id: project.id,
        title: project.title,
        propietario: project.propietario,
        profesional: project.profesional,
        catastro: project.catastro,
        superficie: project.superficie,
        estructura: project.estructura,
        file_url: safeFileUrl,
        file_name: project.fileName,
        file_type: project.fileType,
      },
      { onConflict: 'user_id,client_project_id' }
    );

    if (!error) {
      setCloudSyncStatus('synced');
    } else {
      setCloudSyncStatus('idle');
    }
  };

  const handleProjectCreated = (newProject: ProjectData) => {
    setProjects((prev) => [newProject, ...prev]);
    setActiveProjectId(newProject.id);
    void syncProjectToCloud(newProject);
  };

  const handleDeleteProject = (id: string) => {
    setProjects((prev) => prev.filter((p) => p.id !== id));
    if (activeProjectId === id) {
      setActiveProjectId('default');
    }
    if (supabase && session && id !== 'default') {
      void supabase
        .from('projects')
        .delete()
        .eq('user_id', session.user.id)
        .eq('client_project_id', id);
    }
  };

  const handleResetAnalysis = () => {
    const blankProject: ProjectData = {
      id: `blank_${Date.now()}`,
      title: 'Nuevo Proyecto sin Cargar',
      propietario: 'A especificar',
      profesional: 'A especificar',
      catastro: 'Sin registro',
      superficie: '0 m²',
      estructura: 'Sin definir',
      fileUrl: '/assets/aistudio/plano_aprobado_municipal_87bd728a.pdf',
      fileName: 'Sin_Plano.pdf',
      fileType: 'pdf',
    };
    setProjects([blankProject]);
    setActiveProjectId(blankProject.id);
    void syncProjectToCloud(blankProject);
  };

  // === PRIORIDAD 1: Modal automático de recuperación de contraseña (salta la bienvenida) ===
  if (isPasswordRecoveryOpen) {
    return (
      <PasswordRecoveryModal
        supabase={supabase}
        onComplete={async () => {
          setIsPasswordRecoveryOpen(false);
          await handleRefreshAuthState();
        }}
        onCancel={() => {
          setIsPasswordRecoveryOpen(false);
          if (typeof window !== 'undefined') {
            const cleanUrl = `${window.location.origin}${window.location.pathname}`;
            window.history.replaceState({}, document.title, cleanUrl);
          }
        }}
      />
    );
  }

  // === PRIORIDAD 2: Verificación inicial de sesión ===
  if (!authReady) {
    return (
      <div className="min-h-screen w-full bg-slate-100 flex items-center justify-center p-6">
        <div className="bg-white border-2 border-sky-200 rounded-2xl px-6 py-5 shadow-md flex items-center gap-3">
          <RefreshCw className="w-5 h-5 text-sky-700 animate-spin" />
          <span className="text-sm font-bold text-slate-800">
            Verificando sesión de acceso...
          </span>
        </div>
      </div>
    );
  }

  // === PRIORIDAD 3: Pantalla de inicio (Landing Gate) cuando no hay sesión ===
  if (!session) {
    return (
      <LandingGate
        supabase={supabase}
        configError={supabaseError}
        securityBlocked={securityBlocked}
        onAuthSuccess={handleRefreshAuthState}
      />
    );
  }

  // === PRIORIDAD 4: Control de licencia vencida (para usuarios no admin) ===
  const userIsAdmin = isUserAdmin(session.user.email, profile);
  const licenseMetrics = getLicenseMetrics(profile, nowMs);

  if (!userIsAdmin && licenseMetrics.isExpired) {
    return (
      <LicenseExpiredGate
        supabase={supabase}
        profile={profile}
        mode="blocking"
        onRedeemed={handleRefreshAuthState}
        onSignOut={handleSignOut}
      />
    );
  }

  // === PRIORIDAD 5: Aplicación Principal ===
  const activeProject = projects.find((p) => p.id === activeProjectId) || DEFAULT_PROJECT;

  const handleExportPDF = () => {
    generateProjectPDF(activeProject);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <main className="min-h-screen bg-slate-100 text-slate-900 pb-16 font-sans">
      {/* Top Banner & Header */}
      <header className="border-b-2 border-blue-600 bg-white sticky top-0 z-40 shadow-md no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-700 flex items-center justify-center text-white font-black shadow-md">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-black text-blue-950 tracking-tight flex flex-wrap items-center gap-2">
                <span>Visor y Analizador de Planos Municipales</span>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-blue-100 text-blue-900 border border-blue-300">
                  SISTEMA DE ANÁLISIS TÉCNICO
                </span>
              </h1>
              <p className="text-xs text-slate-600 font-semibold flex flex-wrap items-center gap-2">
                <span>
                  {activeProject.title} — {activeProject.profesional}
                </span>
                {cloudSyncStatus === 'synced' && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700">
                    <Cloud className="w-3 h-3" />
                    Nube sincronizada
                  </span>
                )}
              </p>
            </div>
          </div>

          {/* Action Header Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Active Project Dropdown */}
            {projects.length > 1 && (
              <select
                value={activeProjectId}
                onChange={(e) => setActiveProjectId(e.target.value)}
                className="bg-white text-slate-900 border-2 border-blue-600 rounded-xl text-xs font-bold px-3 py-2 outline-none cursor-pointer"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            )}

            {/* Estado de licencia / activar código */}
            <button
              type="button"
              onClick={() => {
                if (userIsAdmin) {
                  setActiveMainTab('admin');
                } else {
                  setIsLicenseModalOpen(true);
                }
              }}
              className={`px-3 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition border cursor-pointer ${
                userIsAdmin
                  ? 'bg-blue-50 text-blue-900 border-blue-300 hover:bg-blue-100'
                  : 'bg-sky-50 text-sky-900 border-sky-300 hover:bg-sky-100'
              }`}
              title={
                userIsAdmin
                  ? 'Ir al Panel de Administración de Licencias'
                  : 'Activar o renovar licencia con código LIC-PRO-...'
              }
            >
              <Shield className="w-3.5 h-3.5" />
              <span>{licenseMetrics.label}</span>
            </button>

            {/* Export PDF Official Button */}
            <button
              onClick={handleExportPDF}
              className="px-3.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold flex items-center gap-1.5 transition shadow-md cursor-pointer"
              title="Generar PDF estructurado de Ficha Sintética y Balance de Superficies"
            >
              <FileDown className="w-4 h-4" />
              <span>Exportar PDF Ficha</span>
            </button>

            {/* API Key Settings Button */}
            <button
              onClick={() => setIsApiKeyModalOpen(true)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition border-2 cursor-pointer ${
                customApiKey
                  ? 'bg-emerald-100 text-emerald-900 border-emerald-500'
                  : 'bg-white text-blue-800 border-blue-600 hover:bg-blue-50'
              }`}
            >
              <Key className="w-3.5 h-3.5 text-blue-700" />
              <span>{customApiKey ? 'API Key Configurada' : 'Configurar API Key'}</span>
            </button>

            <button
              onClick={handlePrint}
              className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1 transition shadow-md cursor-pointer"
              title="Imprimir"
            >
              <Printer className="w-3.5 h-3.5" />
            </button>

            {/* Botón Salir -> vuelve a la pantalla de inicio */}
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="px-3.5 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-800 border border-red-300 text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer"
              title="Cerrar sesión y volver a la pantalla de inicio"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Salir</span>
            </button>
          </div>
        </div>

        {/* MAIN TOP-LEVEL NAVIGATION TABS */}
        <div className="bg-blue-50 border-t border-blue-200 px-4 sm:px-6 lg:px-8">
          <div className="max-w-7xl mx-auto flex items-center gap-2 overflow-x-auto py-2 scrollbar-thin">
            <button
              onClick={() => setActiveMainTab('portal')}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition shrink-0 cursor-pointer ${
                activeMainTab === 'portal'
                  ? 'bg-blue-700 text-white shadow-md'
                  : 'text-slate-800 hover:text-blue-900 hover:bg-blue-100'
              }`}
            >
              <FolderOpen className="w-4 h-4" />
              <span>1. Portal de Carga de Archivos</span>
              {projects.length > 0 && (
                <span className="bg-white text-blue-900 border border-blue-300 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold">
                  {projects.length}
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveMainTab('visual')}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition shrink-0 cursor-pointer ${
                activeMainTab === 'visual'
                  ? 'bg-blue-700 text-white shadow-md'
                  : 'text-slate-800 hover:text-blue-900 hover:bg-blue-100'
              }`}
            >
              <Eye className="w-4 h-4" />
              <span>2. Explorador Visual y Análisis IA</span>
            </button>

            <button
              onClick={() => setActiveMainTab('desglose')}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition shrink-0 cursor-pointer ${
                activeMainTab === 'desglose'
                  ? 'bg-blue-700 text-white shadow-md'
                  : 'text-slate-800 hover:text-blue-900 hover:bg-blue-100'
              }`}
            >
              <HardHat className="w-4 h-4" />
              <span>3. Desglose Técnico y Balance de Superficies</span>
            </button>

            <button
              onClick={() => setActiveMainTab('inteligencia')}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition shrink-0 cursor-pointer ${
                activeMainTab === 'inteligencia'
                  ? 'bg-blue-700 text-white shadow-md'
                  : 'text-slate-800 hover:text-blue-900 hover:bg-blue-100'
              }`}
            >
              <Sparkles className="w-4 h-4" />
              <span>4. Consultas e Inteligencia de Obra</span>
            </button>

            <button
              onClick={() => setActiveMainTab('costos')}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition shrink-0 cursor-pointer ${
                activeMainTab === 'costos'
                  ? 'bg-emerald-700 text-white shadow-md'
                  : 'text-emerald-950 bg-emerald-100 hover:bg-emerald-200 border border-emerald-400 font-extrabold'
              }`}
            >
              <Calculator className="w-4 h-4 text-emerald-800" />
              <span>5. Costos Aproximados Totales</span>
            </button>

            {userIsAdmin && (
              <button
                onClick={() => setActiveMainTab('admin')}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition shrink-0 cursor-pointer ${
                  activeMainTab === 'admin'
                    ? 'bg-slate-900 text-white shadow-md'
                    : 'text-slate-900 bg-white hover:bg-slate-100 border border-slate-300 font-extrabold'
                }`}
              >
                <Shield className="w-4 h-4" />
                <span>6. Administración de Licencias</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-8">
        {/* Quick Highlights Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 no-print">
          <div className="bg-white border-2 border-blue-600 p-3.5 rounded-xl flex items-center gap-3 shadow-sm">
            <div className="w-9 h-9 rounded-lg bg-blue-100 border border-blue-300 flex items-center justify-center text-blue-800 shrink-0 font-bold">
              <Ruler className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[10px] text-slate-600 uppercase font-bold">Superficie Total</div>
              <div
                className="text-xs font-black text-slate-900 font-mono truncate max-w-[140px]"
                title={activeProject.superficie}
              >
                {activeProject.superficie}
              </div>
            </div>
          </div>

          <div className="bg-white border-2 border-blue-600 p-3.5 rounded-xl flex items-center gap-3 shadow-md">
            <div className="w-9 h-9 rounded-lg bg-blue-100 border border-blue-300 flex items-center justify-center text-blue-800 shrink-0 font-bold">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[10px] text-slate-600 uppercase font-bold">Normativa Sísmica</div>
              <div className="text-xs font-black text-blue-900 font-mono">Ley 10575/2018</div>
            </div>
          </div>

          <div className="bg-white border-2 border-blue-600 p-3.5 rounded-xl flex items-center gap-3 shadow-md">
            <div className="w-9 h-9 rounded-lg bg-blue-100 border border-blue-300 flex items-center justify-center text-blue-800 shrink-0 font-bold">
              <Award className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[10px] text-slate-600 uppercase font-bold">Firma Digital</div>
              <div className="text-xs font-black text-slate-900 font-mono">Verificada</div>
            </div>
          </div>

          <div className="bg-white border-2 border-blue-600 p-3.5 rounded-xl flex items-center gap-3 shadow-md">
            <div className="w-9 h-9 rounded-lg bg-blue-100 border border-blue-300 flex items-center justify-center text-blue-800 shrink-0 font-bold">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[10px] text-slate-600 uppercase font-bold">Catastro</div>
              <div
                className="text-xs font-black text-slate-900 font-mono truncate max-w-[140px]"
                title={activeProject.catastro}
              >
                {activeProject.catastro}
              </div>
            </div>
          </div>
        </div>

        {/* Dynamic Main Tab Display */}

        {/* TAB 1: Portal de Carga de Archivos */}
        {activeMainTab === 'portal' && (
          <section>
            <PortalDeCarga
              projects={projects}
              activeProjectId={activeProjectId}
              onSelectProject={setActiveProjectId}
              onProjectCreated={handleProjectCreated}
              onDeleteProject={handleDeleteProject}
              onResetAnalysis={handleResetAnalysis}
            />
          </section>
        )}

        {/* TAB 2: Explorador Visual y Análisis IA */}
        {activeMainTab === 'visual' && (
          <section className="space-y-4">
            <BlueprintViewer
              activeProject={activeProject}
              allProjects={projects}
              customApiKey={customApiKey}
            />
          </section>
        )}

        {/* TAB 3: Desglose Técnico y Balance de Superficies */}
        {activeMainTab === 'desglose' && (
          <section className="space-y-4">
            <BlueprintDataSummary
              key="desglose"
              activeProject={activeProject}
              initialTab="computos"
            />
          </section>
        )}

        {/* TAB 4: Consultas e Inteligencia de Obra */}
        {activeMainTab === 'inteligencia' && (
          <section className="space-y-4">
            <AIBlueprintAssistant
              customApiKey={customApiKey}
              onOpenKeyModal={() => setIsApiKeyModalOpen(true)}
              activeProject={activeProject}
            />
          </section>
        )}

        {/* TAB 5: Costos Aproximados Totales */}
        {activeMainTab === 'costos' && (
          <section className="space-y-4">
            <BlueprintDataSummary
              key="costos"
              activeProject={activeProject}
              initialTab="costos"
            />
          </section>
        )}

        {/* TAB 6: Administración de Licencias (solo administrador) */}
        {activeMainTab === 'admin' && userIsAdmin && (
          <section className="space-y-4">
            <AdminLicensesPanel
              supabase={supabase}
              currentUserId={session.user.id}
            />
          </section>
        )}
      </div>

      {/* Modals */}
      <ApiKeyModal
        isOpen={isApiKeyModalOpen}
        onClose={() => setIsApiKeyModalOpen(false)}
        onSaveKey={handleSaveApiKey}
        currentKey={customApiKey}
      />

      <NewProjectModal
        isOpen={isNewProjectModalOpen}
        onClose={() => setIsNewProjectModalOpen(false)}
        onProjectCreated={handleProjectCreated}
      />

      {isLicenseModalOpen && (
        <LicenseExpiredGate
          supabase={supabase}
          profile={profile}
          mode="modal"
          onRedeemed={handleRefreshAuthState}
          onSignOut={handleSignOut}
          onClose={() => setIsLicenseModalOpen(false)}
        />
      )}
    </main>
  );
}
