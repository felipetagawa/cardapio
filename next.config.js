/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    // SDK do Gemini (pedido por voz): fica fora do bundle e é carregado do node_modules na função.
    // Assim o `ws` dele não reclama de pacotes opcionais (bufferutil, utf-8-validate).
    serverComponentsExternalPackages: ["@google/genai"],
  },
}

module.exports = nextConfig
