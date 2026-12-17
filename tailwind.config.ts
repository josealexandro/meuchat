import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // Fundo escuro (tema do print). Os tons usados no app hoje
        // (primary-700/800/900) continuam existindo, agora em cinza-escuro.
        primary: {
          50: "#f5f6f8",
          100: "#e9ebf0",
          200: "#cfd3dd",
          300: "#a7adbd",
          400: "#7b8296",
          500: "#5a6172",
          600: "#454b5a",
          700: "#2a2f3d",
          800: "#1a1e2a",
          900: "#101320",
          950: "#0a0b13",
        },
        // Roxo (destaque do print). Hoje é laranja; vira roxo.
        accent: {
          300: "#c4b5fd",
          400: "#a78bfa",
          500: "#8b5cf6",
          600: "#7c3aed",
          700: "#6d28d9",
        },
      },
    },
  },
  plugins: [],
};

export default config;
