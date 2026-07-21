import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        terminal: {
          bg: "#05070d",
          panel: "rgba(11, 18, 32, 0.78)",
          border: "rgba(125, 211, 252, 0.18)",
          blue: "#38bdf8",
          cyan: "#22d3ee",
          green: "#22c55e",
          amber: "#f59e0b",
          red: "#ef4444",
          muted: "#94a3b8"
        }
      },
      boxShadow: {
        glow: "0 0 40px rgba(56, 189, 248, 0.14)",
        card: "0 18px 80px rgba(0, 0, 0, 0.35)"
      }
    }
  },
  plugins: []
};

export default config;
