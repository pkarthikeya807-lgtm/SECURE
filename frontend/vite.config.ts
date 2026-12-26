import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'],
      manifest: {
        name: 'Our Private Space',
        short_name: 'Our Space',
        description: 'End-to-end encrypted private messaging space exclusively for two.',
        theme_color: '#0C0E14',
        background_color: '#0C0E14',
        display: 'standalone',
        orientation: 'portrait-primary',
        start_url: '/',
        scope: '/',
        categories: ['social', 'communication'],
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512-maskable.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,wasm,woff2}'],
        maximumFileSizeToCacheInBytes: 12 * 1024 * 1024, // Allow Rust Crypto WASM asset
        // CRITICAL SECURITY: NEVER cache Matrix API responses, keys, or media in Service Worker
        navigateFallbackDenylist: [/^\/_matrix/, /^\/_synapse/, /^\/livekit/],
        runtimeCaching: [],
      },
    }),
  ],
  resolve: {
    alias: {
      // Ensure browser builds always use the Web Crypto implementation (never Node crypto)
      'matrix-encrypt-attachment': 'matrix-encrypt-attachment/lib/webcrypto.js',
    },
  },
  optimizeDeps: {
    exclude: ['@matrix-org/matrix-sdk-crypto-wasm'],
  },
  build: {
    target: 'esnext',
    sourcemap: false, // Never publish source maps in production
  },
  server: {
    port: 5173,
    headers: {
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    },
  },
});
