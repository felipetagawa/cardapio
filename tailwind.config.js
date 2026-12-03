/** @type {import('tailwindcss').Config} */
module.exports = {
    content: [
        './app/**/*.{js,ts,jsx,tsx,mdx}',
        './components/**/*.{js,ts,jsx,tsx,mdx}',
    ],
    theme: {
        extend: {
            // Link do cliente ("Comanda"): preto, vermelho, dourado só em preço, papel no pedido.
            colors: {
                jp: {
                    ground: "#0d0b0a",
                    panel: "#171311",
                    line: "#2c2622",
                    ink: "#f4ede3",
                    muted: "#a99d8e",
                    red: "#e2332e",
                    "red-deep": "#8f1b17",
                    "red-ink": "#a3221c",
                    gold: "#dcab4c",
                    paper: "#f3eee5",
                    "paper-ink": "#1d1916",
                    "paper-muted": "#6d625a",
                    "paper-line": "#c9bfb2",
                    ok: "#4fb46a",
                },
            },
            fontFamily: {
                display: ["var(--font-display)", "Georgia", "serif"],
                ui: ["var(--font-ui)", "system-ui", "sans-serif"],
            },
        },
    },
    plugins: [],
}
