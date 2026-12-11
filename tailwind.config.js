/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        // Colours come from CSS variables (src/index.css) so the app can switch between dark and light.
        kxbg: 'rgb(var(--kx-bg) / <alpha-value>)',
        kxsurface: 'rgb(var(--kx-surface) / <alpha-value>)',
        kxsurface2: 'rgb(var(--kx-surface2) / <alpha-value>)',
        kxblue: 'rgb(var(--kx-blue) / <alpha-value>)',
        kxpurple: 'rgb(var(--kx-purple) / <alpha-value>)',
        kxpink: 'rgb(var(--kx-pink) / <alpha-value>)',
        kxmist: 'rgb(var(--kx-mist) / <alpha-value>)',
        kxmistdim: 'rgb(var(--kx-mistdim) / <alpha-value>)',
        // kxfg: main text and the faint lines/fills drawn with it (white in dark mode, ink in light mode)
        kxfg: 'rgb(var(--kx-fg) / <alpha-value>)',
        // kxon: text that sits on a coloured button or dark panel; stays white in both modes
        kxon: 'rgb(255 255 255 / <alpha-value>)',
      },
      fontFamily: {
        display: ['"Space Grotesk"', 'sans-serif'],
        body: ['Inter', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      backgroundImage: {
        'kx-gradient': 'linear-gradient(120deg, #D946C6 0%, #8B5CF6 48%, #00A3FF 100%)',
      },
      boxShadow: {
        glow: '0 0 0 1px rgba(148,163,184,.12), 0 20px 60px -25px rgba(0,163,255,.35)',
      },
      keyframes: {
        'fade-up': { '0%': { opacity: 0, transform: 'translateY(14px)' }, '100%': { opacity: 1, transform: 'translateY(0)' } },
        shimmer: { '0%': { backgroundPosition: '-400px 0' }, '100%': { backgroundPosition: '400px 0' } },
      },
      animation: {
        'fade-up': 'fade-up .5s cubic-bezier(.16,1,.3,1) both',
        shimmer: 'shimmer 1.6s linear infinite',
      },
    },
  },
  plugins: [],
}
