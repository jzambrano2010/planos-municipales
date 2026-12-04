import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '600', '700'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Visor y Analizador de Planos Municipales',
  description:
    'Aplicación interactiva para análisis técnico, cálculo de superficies y exploración detallada de planos de arquitectura y estructura aprobados.',
  openGraph: {
    title: 'Visor y Analizador de Planos Municipales',
    description:
      'Análisis minucioso del plano aprobado municipal: Planta Baja, Planta Alta, Estructura, Fundaciones, Cortes y Balance de Superficies.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Visor y Analizador de Planos Municipales',
    description:
      'Análisis minucioso del plano aprobado municipal: Planta Baja, Planta Alta, Estructura, Fundaciones, Cortes y Balance de Superficies.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${plusJakarta.variable} ${jetbrainsMono.variable}`}>
      <body
        suppressHydrationWarning
        className="bg-slate-100 text-slate-900 antialiased min-h-screen selection:bg-sky-500 selection:text-white font-sans"
      >
        {children}
      </body>
    </html>
  );
}
