import tailwindcss from '@tailwindcss/vite';

const devApiTarget = `http://127.0.0.1:${process.env.WS_PORT || 3001}`;

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  ssr: false,
  devtools: { enabled: false },

  app: {
    head: {
      title: 'ClipSync',
      htmlAttrs: {
        lang: 'en',
        style: 'color-scheme: dark;',
      },
      meta: [
        { name: 'theme-color', content: '#111214' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      ],
      link: [
        { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
        { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
        {
          rel: 'stylesheet',
          href: 'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600&family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@600;700&display=swap',
        },
      ],
    },
  },

  modules: ['@vueuse/nuxt'],
  css: ['~/assets/css/main.css'],

  vite: {
    plugins: [tailwindcss()],
    server: {
      proxy: {
        '/ws': { target: devApiTarget, ws: true },
        '/upload': { target: devApiTarget },
        '/files': { target: devApiTarget },
        '/ip': { target: devApiTarget },
        '/health': { target: devApiTarget },
      },
    },
  },

  devServer: {
    port: Number(process.env.NUXT_PORT) || 3000,
    host: '0.0.0.0',
  },
});
