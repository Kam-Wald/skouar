import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: process.env.GITHUB_ACTIONS ? '/skouar/' : '/',
  define: {
    'import.meta.env.SKOUAR_VERSION': JSON.stringify(process.env.npm_package_version ?? 'dev')
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icons/icon-512.png'],
      manifest: {
        name: 'Skouar',
        short_name: 'Skouar',
        description:
          "Lanceur d’applications local-first (PWA) — 100 % hors ligne, aucune télémétrie",
        theme_color: '#0d9488',
        background_color: '#0f172a',
        display: 'standalone',
        start_url: '.',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/icon-512-maskable.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,bcmap,pfb,ttf,woff,woff2}', 'launcher-bg/previews/*.webp'],
        // ressources OCR : servies à la demande (préparation hors ligne explicite), jamais dans le précache de base
        globIgnores: ['**/ocr/**'],
        runtimeCaching: [
          {
            urlPattern: /\/ocr\//,
            handler: 'CacheFirst',
            options: { cacheName: 'skouar-ocr', expiration: { maxEntries: 16, maxAgeSeconds: 60 * 60 * 24 * 30 } }
          }
        ],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024
      }
    })
  ]
})
