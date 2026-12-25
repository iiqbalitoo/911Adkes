/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/**/*.{astro,html,js,jsx,ts,tsx,md,mdx}',
    './public/**/*.js',
  ],
  safelist: [
    // dynamic badge/status colors built via template substitution
    'bg-amber-100', 'text-amber-800',
    'bg-blue-100', 'text-blue-800', 'border-blue-200',
    'bg-purple-100', 'text-purple-800', 'border-purple-200',
    'bg-emerald-100', 'text-emerald-800', 'border-emerald-200',
    'bg-red-100', 'text-red-800', 'border-red-200',
    'bg-slate-100', 'text-slate-800', 'border-slate-200',
    'bg-brand-700', 'bg-brand-800', 'bg-brand-500',
    'bg-emerald-600', 'bg-red-600',
    'bg-brand-100', 'text-brand-800',
    'bg-sky-600', 'bg-sky-700',
    'bg-amber-600',
    'bg-slate-800', 'bg-slate-900',
    'text-amber-700', 'text-emerald-700', 'text-slate-500', 'text-slate-600', 'text-slate-700',
    'border-amber-200', 'border-amber-100',
    'border-sky-100', 'border-emerald-100',
    'border-slate-100', 'border-slate-200',
    'border-brand-100', 'border-brand-200',
    // Palet Ilustratif (dynamic via template string di JS)
    'bg-ilust-yellow', 'bg-ilust-green', 'bg-ilust-greenHover', 'bg-ilust-lightGreen', 'bg-white',
    'text-ilust-green', 'text-ilust-green/50', 'text-ilust-green/60', 'text-ilust-green/70',
    'border-ilust-yellow', 'border-[#DCEFD8]', 'border-[#DCEFD8]/60', 'border-[#F4EFE2]',
    'hover:bg-ilust-greenHover', 'hover:bg-[#FFE085]', 'hover:bg-[#F5F5F5]', 'hover:bg-[#F4EFE2]',
    'focus:bg-white', 'focus:ring-2', 'focus:ring-[#163C2F]', 'focus:border-[#DCEFD8]',
    // animations used dynamically
    'animate-spin', 'animate-pulse', 'animate-pulse-soft',
    'translate-y-2', 'translate-y-0.5', 'opacity-0',
    'will-change-transform',
    // modal / toast utilities rebuilt in JS
    'pointer-events-auto', 'pointer-events-none',
    'backdrop-blur-md', 'backdrop-blur-xl', 'backdrop-blur-sm',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'sans-serif'],
        mono: ['"Plus Jakarta Sans"', 'sans-serif'],
        display: ['Fraunces', 'Georgia', 'serif'],
        baloo: ['"Baloo 2"', 'Georgia', 'serif'],
        nunito: ['"Nunito"', 'sans-serif'],
      },
      colors: {
        // Palet "cream & dark green" (Organic Warm): hijau hutan hangat.
        brand: {
          50: '#f3f7ec',
          100: '#e6ecda',
          200: '#cfdcbd',
          300: '#aec797',
          400: '#7fae66',
          500: '#5c9a4a',
          600: '#4b8a3d',
          700: '#3f7d3a',
          800: '#326530',
          900: '#2a5228',
          950: '#1e2d1a',
        },
        // Palet "Ilustratif" (C. Ilustratif): cream bg, hijau tua #163C2F, kuning #FFD45C, hijau muda #DCEFD8
        ilust: {
          cream: '#FCFBF4',
          green: '#163C2F',
          greenHover: '#1F6B45',
          yellow: '#FFD45C',
          lightGreen: '#DCEFD8',
        },
        // Netral dingin (slate) di-remap ke oliva hangat: halaman beige,
        // teks tinta hangat, garis hangat — seluruh situs ikut tema tanpa
        // mengganti ratusan kelas satu per satu.
        slate: {
          50: '#f4efe2',
          100: '#efe9d7',
          200: '#e2dac4',
          300: '#cfc5a8',
          400: '#6a6752',
          500: '#5f5c48',
          600: '#514e3c',
          700: '#454233',
          800: '#38352a',
          900: '#2b2a20',
          950: '#211f18',
        },
        // Putih murni diganti krem (kartu/panel); teks putih jadi krem.
        white: '#fbf8ef',
        // Panel gelap dashboard: hitam kehijauan hangat.
        surface: {
          0: '#131611',
          50: '#191d15',
          100: '#1f2419',
          200: '#262c1f',
          300: '#2f3626',
          400: '#3a4230',
          500: '#48513b',
          600: '#59634a',
          700: '#6d785c',
          800: '#879271',
          900: '#a3ad8e',
        },
      },
      boxShadow: {
        soft: '0 8px 24px rgba(43, 42, 32, .08)',
        lift: '0 16px 40px rgba(43, 42, 32, .13)',
        ring: '0 0 0 1px rgba(43, 42, 32, .10)',
        offset: '5px 5px 0 #1e2d1a',
      },
      borderRadius: {
        xl: '1.625rem',
        '2xl': '1.625rem',
        '3xl': '1.625rem',
      },
      transitionTimingFunction: {
        // Satu easing untuk seluruh situs: terasa halus, bukan "default CSS"
        'out-expo': 'cubic-bezier(.16, 1, .3, 1)',
      },
      keyframes: {
        'shimmer': { '0%,100%': { backgroundPosition: '0% 50%' }, '50%': { backgroundPosition: '100% 50%' } },
        'float': { '0%,100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-6px)' } },
        'pulse-soft': { '0%,100%': { opacity: '0.6' }, '50%': { opacity: '1' } },
        'reveal': { '0%': { opacity: '0', transform: 'translateY(20px)' }, '100%': { opacity: '1', transform: 'translateY(0)' } },
        'hero-in': { '0%': { opacity: '0', transform: 'translateY(30px) scale(0.97)' }, '100%': { opacity: '1', transform: 'translateY(0) scale(1)' } },
        'page-in': { '0%': { opacity: '0' }, '100%': { opacity: '1' } },
        'slide-down': { '0%': { maxHeight: '0', opacity: '0' }, '100%': { maxHeight: '400px', opacity: '1' } },
        'slide-up': { '0%': { maxHeight: '400px', opacity: '1' }, '100%': { maxHeight: '0', opacity: '0' } },
      },
      animation: {
        'shimmer': 'shimmer 10s ease infinite',
        'float': 'float 5s ease-in-out infinite',
        'pulse-soft': 'pulse-soft 3s ease-in-out infinite',
        'reveal': 'reveal 0.5s ease-out forwards',
        'hero-in': 'hero-in 0.7s ease-out forwards',
        'page-in': 'page-in 0.4s ease-out',
        'slide-down': 'slide-down 0.3s ease-out forwards',
        'slide-up': 'slide-up 0.3s ease-out forwards',
      },
    },
  },
  plugins: [],
}
