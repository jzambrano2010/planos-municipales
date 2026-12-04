# Visor y Analizador de Planos Municipales

App **Next.js 15** (App Router). No usa `index.html`: Vercel la detecta sola
porque `package.json` y `next.config.ts` están en la **raíz** del repo.

## 1. Subir a GitHub
La raíz del repositorio debe contener directamente `package.json`, `app/`, `components/`, etc.
(no una carpeta intermedia).

```bash
git init
git add .
git commit -m "Primera versión"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/TU_REPO.git
git push -u origin main
```

## 2. Desplegar en Vercel
1. Add New → Project → importar el repo.
2. Framework Preset: **Next.js** (autodetectado). Root Directory: vacío (`./`).
3. Environment Variables (ver `.env.example`):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `GEMINI_API_KEY` (opcional)
4. Deploy. Si cambiás variables después, hacé **Redeploy**.

## 3. Configurar Supabase (clave para que funcione el login)
1. **SQL Editor** → pegar y ejecutar `supabase/schema.sql`.
2. **Authentication → URL Configuration**:
   - *Site URL*: `https://TU-APP.vercel.app`
   - *Redirect URLs*: agregar `https://TU-APP.vercel.app/**` y `http://localhost:3000/**`
3. **Authentication → Providers → Email**: si no querés confirmar correo, desactivar "Confirm email".
4. Verificar que el proyecto no esté **pausado** (plan gratuito).
5. La clave debe ser la pública (`sb_publishable_...` o `anon`), nunca `service_role`.

## Desarrollo local
```bash
cp .env.example .env.local   # completar valores
npm install
npm run dev
```
