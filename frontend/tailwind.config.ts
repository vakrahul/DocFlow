import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        obsidian: {
          950: "#06080C",
          900: "#0B0F17",
          850: "#101622",
          800: "#161F30",
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        mono: ["var(--font-jetbrains-mono)", "ui-monospace", "monospace"],
      },
      boxShadow: {
        glow: "0 0 28px -6px rgba(34, 211, 238, 0.3)",
        emeraldGlow: "0 0 32px -6px rgba(16, 185, 129, 0.35)",
        panel:
          "0 12px 36px -12px rgba(0, 0, 0, 0.65), inset 0 1px 0 rgba(255, 255, 255, 0.05)",
      },
      keyframes: {
        scanBeam: {
          "0%": { transform: "translateY(-10%)", opacity: "0.2" },
          "15%": { opacity: "1" },
          "85%": { opacity: "1" },
          "100%": { transform: "translateY(1100%)", opacity: "0.2" },
        },
        subtlePulse: {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0.45" },
        },
      },
      animation: {
        scanBeam: "scanBeam 2.1s cubic-bezier(0.4, 0, 0.2, 1) infinite",
        subtlePulse: "subtlePulse 2s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};

export default config;
