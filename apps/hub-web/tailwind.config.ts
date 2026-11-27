import type { Config } from 'tailwindcss';
import plugin from 'tailwindcss/plugin';

const config: Config = {
  content: [
    './src/**/*.{js,ts,jsx,tsx,mdx}',
    '../../packages/ui/src/**/*.{js,ts,jsx,tsx}',
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        background: 'var(--background)',
        foreground: 'var(--foreground)',
        // السلم المحايد الموحّد (WP3): بديل slate/gray — درجاته متغيرات
        // ثيم في globals.css (--n-100..--n-950)، لا ألوان ثابتة هنا.
        n: {
          100: 'rgb(var(--n-100-rgb) / <alpha-value>)',
          200: 'rgb(var(--n-200-rgb) / <alpha-value>)',
          300: 'rgb(var(--n-300-rgb) / <alpha-value>)',
          400: 'rgb(var(--n-400-rgb) / <alpha-value>)',
          500: 'rgb(var(--n-500-rgb) / <alpha-value>)',
          600: 'rgb(var(--n-600-rgb) / <alpha-value>)',
          700: 'rgb(var(--n-700-rgb) / <alpha-value>)',
          800: 'rgb(var(--n-800-rgb) / <alpha-value>)',
          900: 'rgb(var(--n-900-rgb) / <alpha-value>)',
          950: 'rgb(var(--n-950-rgb) / <alpha-value>)',
        },
        // Deep Obsidian & Black Tones
        obsidian: {
          950: '#06030D',
          900: '#090514',
          850: '#110A22',
          800: '#180E30',
          700: '#231442',
        },
        // يجعل كل أصناف purple-* في المشروع تتبع الثيم النشط (بنفسجي/أزرق/جوجل) مع دعم الشفافية مثل /60
        purple: {
          50: 'rgb(var(--brand-50-rgb) / <alpha-value>)',
          100: 'rgb(var(--brand-100-rgb) / <alpha-value>)',
          200: 'rgb(var(--brand-200-rgb) / <alpha-value>)',
          300: 'rgb(var(--brand-300-rgb) / <alpha-value>)',
          400: 'rgb(var(--brand-400-rgb) / <alpha-value>)',
          500: 'rgb(var(--brand-500-rgb) / <alpha-value>)',
          600: 'rgb(var(--brand-600-rgb) / <alpha-value>)',
          700: 'rgb(var(--brand-700-rgb) / <alpha-value>)',
          800: 'rgb(var(--brand-800-rgb) / <alpha-value>)',
          900: 'rgb(var(--brand-900-rgb) / <alpha-value>)',
          950: 'rgb(var(--brand-950-rgb) / <alpha-value>)',
        },
        // Royal Violet Brand Palette (beIN & Luxury Style)
        brand: {
          50: '#FAF5FF',
          100: '#F3E8FF',
          200: '#E9D5FF',
          300: '#D8B4FE',
          400: '#C084FC',
          500: '#A855F7',
          600: '#9333EA',
          700: '#7E22CE', // Royal Violet Core
          800: '#6B21A8',
          900: '#581C87',
          950: '#3B0764',
        },
        // Champagne Gold (from TripYouIN Identity)
        gold: {
          400: '#FBBF24',
          500: '#F59E0B',
          600: '#D97706',
          700: '#B45309',
        },
      },
      fontFamily: {
        sans: [
          'var(--font-ui)',
          'DIN Next LT Arabic',
          'SST Arabic',
          '-apple-system',
          'BlinkMacSystemFont',
          'Segoe UI',
          'Roboto',
          'sans-serif',
        ],
      },
      borderRadius: {
        '2xl': '1rem',
        '3xl': '1.5rem',
      },
      // ── رموز التصميم v2 (WP1) — تقرأ متغيرات globals.css ──
      // text-base-ui / text-list / text-meta / text-micro
      fontSize: {
        'base-ui': ['var(--fs-base)', { lineHeight: '1.5' }],
        list: ['var(--fs-list)', { lineHeight: '1.4' }],
        meta: ['var(--fs-meta)', { lineHeight: '1.6' }],
        micro: ['var(--fs-micro)', { lineHeight: '1.4' }],
      },
      // h-row / h-ctl (+ min-h-row / min-h-ctl)
      height: {
        row: 'var(--row-h)',
        ctl: 'var(--ctl-h)',
      },
      minHeight: {
        row: 'var(--row-h)',
        ctl: 'var(--ctl-h)',
      },
      // w-rail / w-list / w-info (+ w-rail-open لتمدد الشريط في WP2)
      width: {
        rail: 'var(--rail-w)',
        'rail-open': 'var(--rail-w-open)',
        list: 'var(--list-w)',
        info: 'var(--info-w)',
      },
      // mr-rail: هامش المحتوى بمقدار عرض الشريط المطوي (WP2)
      // mr-rail-open: هامش المحتوى عند تثبيت الشريط متمدداً (NAV-FIX)
      margin: {
        rail: 'var(--rail-w)',
        'rail-open': 'var(--rail-w-open)',
      },
      // max-w-bubble
      maxWidth: {
        bubble: 'var(--bubble-max)',
      },
      boxShadow: {
        'glow-violet': '0 0 35px -5px rgba(139, 92, 246, 0.25)',
        'glow-gold': '0 0 35px -5px rgba(217, 119, 6, 0.2)',
      },
    },
  },
  plugins: [
    // ═══════════════════════════════════════════════════════
    // Arabic RTL Plugin — ضبط النص العربي وثنائي الاتجاه
    // ═══════════════════════════════════════════════════════
    plugin(function ({ addUtilities }) {
      addUtilities({
        // حاوية RTL كاملة
        '.rtl-container': {
          direction: 'rtl',
          textAlign: 'right',
          unicodeBidi: 'embed',
        },
        // عزل الكلمات الإنجليزية / الأرقام / الأكواد
        '.ltr-isolate': {
          display: 'inline-block',
          direction: 'ltr',
          unicodeBidi: 'isolate',
        },
        // أرقام وأكواد monospace محاذية يساراً داخل نص RTL
        '.ltr-mono': {
          display: 'inline-block',
          direction: 'ltr',
          unicodeBidi: 'isolate',
          fontVariantNumeric: 'tabular-nums',
          letterSpacing: '0.03em',
        },
        // إخفاء التمرير مع الحفاظ على الوظيفة
        '.scrollbar-none': {
          scrollbarWidth: 'none',
          '&::-webkit-scrollbar': { display: 'none' },
        },
        // حشوة فقاعة الرسالة من رمز WP1 (قيمتان: عمودي/أفقي)
        '.bubble-pad': {
          padding: 'var(--bubble-pad)',
        },
      });
    }),
  ],
};

export default config;
