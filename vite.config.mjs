import path from 'node:path';
import {readFileSync} from 'node:fs';
import preact from '@preact/preset-vite';
import {createServer as createViteServer, defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';
import {renderToString} from 'preact-render-to-string';
import {h} from 'preact';

const appRoot = path.resolve('app');
const outputRoot = path.resolve('dist');

function inlineGeneratorThumbs() {
  return {
    name: 'inline-generator-thumbs',
    transformIndexHtml(html) {
      return html.replace(
          /<img src="(?:\/|\.\/)?res\/generator-thumbs\/([^"]+\.svg)" alt="" \/>/g,
          (_match, filename) => readFileSync(
              path.join(appRoot, 'public/res/generator-thumbs', filename),
              'utf8').trim());
    },
  };
}

function prerenderPageShells() {
  let closed = false;
  let prerenderServer = null;
  async function getPrerenderServer() {
    if (!prerenderServer) {
      prerenderServer = await createViteServer({
        configFile: false,
        root: appRoot,
        plugins: [preact()],
        server: {middlewareMode: true, hmr: false},
        appType: 'custom',
      });
    }
    return prerenderServer;
  }
  return {
    name: 'prerender-page-shells',
    async transformIndexHtml(html) {
      html = html
          .replace('<html>', '<html lang="en">')
          .replace(
              '<meta charset="utf-8" />',
              '<meta charset="utf-8" />\n    <meta name="description" content="Generate Android launcher, notification, app shortcut, generic icons and nine-patch assets in your browser." />');
      html = html.replace(
          '</title>',
          '</title>\n'
          + '    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Roboto:wght@400;500&amp;family=Roboto+Mono:wght@400;500&amp;display=swap" />\n'
          + '    <link rel="stylesheet" href="https://fonts.googleapis.com/icon?family=Material+Icons" />');
      if (!html.includes('rel="icon"')) {
        html = html.replace(
            '</title>',
            '</title>\n'
            + '    <link href="./favicon.ico" rel="icon" sizes="32x32 48x48" />');
      }
      if (!html.includes('rel="apple-touch-icon"')) {
        html = html.replace(
            '</title>',
            '</title>\n'
            + '    <link href="./pwa-192.png" rel="apple-touch-icon" sizes="192x192" />');
      }
      const match = html.match(/<body[^>]*data-generator="([^"]+)"/);
      if (!match) return html;
      const route = match[1];
      const server = await getPrerenderServer();
      const {PageLayoutShell, routeDetails} =
          await server.ssrLoadModule(
              '/components/page-layout.jsx');
      const details = routeDetails[route];
      const shell = renderToString(
          h(PageLayoutShell, {routeName: route}));
      return html
          .replace('<body data-generator="' + route + '">', `<body data-generator="${route}" class="${details.bodyClass}">`)
          .replace('<div id="app"></div>', `<div id="app">${shell}</div>`);
    },
    async closeBundle() {
      if (!closed) {
        closed = true;
        if (prerenderServer) {
          await prerenderServer.close();
        }
      }
    },
  };
}

export default defineConfig(({command}) => ({
  base: './',
  root: appRoot,
  plugins: [
    preact(),
    inlineGeneratorThumbs(),
    prerenderPageShells(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      manifest: {
        name: 'Android Asset Studio',
        short_name: 'Asset Studio',
        description: 'Generate Android app icons and assets.',
        id: './',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#2979ff',
        icons: [
          {
            src: './pwa-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: './pwa-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: './pwa-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
        navigateFallback: null,
        cleanupOutdatedCaches: true,
        skipWaiting: true,
        clientsClaim: true,
        runtimeCaching: [
          {
            urlPattern: ({request}) => request.mode === 'navigation',
            handler: 'NetworkFirst',
            options: {
              cacheName: 'pages',
              networkTimeoutSeconds: 3,
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern:
                /^https:\/\/(?:fonts|www)\.(?:googleapis|gstatic)\.com\/(.*)/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts',
              expiration: {
                maxEntries: 20,
                purgeOnQuotaError: true,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
  ],
  build: {
    emptyOutDir: true,
    minify: 'oxc',
    rolldownOptions: {
      input: {
        index: path.resolve(appRoot, 'index.html'),
        launcher: path.resolve(appRoot, 'icons-launcher.html'),
        appShortcut: path.resolve(appRoot, 'icons-app-shortcut.html'),
        notification: path.resolve(appRoot, 'icons-notification.html'),
        generic: path.resolve(appRoot, 'icons-generic.html'),
        actionbar: path.resolve(appRoot, 'icons-actionbar.html'),
        ninepatch: path.resolve(appRoot, 'nine-patches.html'),
      },
      output: {
        assetFileNames: 'assets/[name]-[hash].[ext]',
        entryFileNames: 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
      },
    },
    outDir: outputRoot,
  },
}));
