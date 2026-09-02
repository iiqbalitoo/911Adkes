/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './*.html',
    './*.js',
    './assets/js/**/*.js',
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
      },
      colors: {
        brand: {
          50: '#f0fdf4',
          100: '#dcfce7',
          200: '#bbf7d0',
          300: '#86efac',
          400: '#4ade80',
          500: '#10b981',
          600: '#059669',
          700: '#047857',
          800: '#065f46',
          900: '#022c22',
        },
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
