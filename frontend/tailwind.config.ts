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
        brand: {
          50: "#eef9f7",
          100: "#d4f1ec",
          200: "#abe3da",
          500: "#0f9488",
          600: "#0d7c72",
          700: "#0b635b",
          800: "#0b4f4a",
          900: "#0a403c",
        },
      },
    },
  },
  plugins: [],
};

export default config;
