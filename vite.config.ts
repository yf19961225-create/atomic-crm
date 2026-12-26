import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { readFileSync } from "node:fs";
import { assertDeploymentBuildTarget } from "./server/deploymentBuildTarget";
import { resolveBuildSha } from "./server/buildSha";
const deploymentTarget = assertDeploymentBuildTarget(process.env);
const mobileStart =
  deploymentTarget !== null &&
  process.env.VITE_DISABLE_EMAIL_PASSWORD_AUTHENTICATION !== "true" &&
  !process.env.VITE_GOOGLE_WORKPLACE_DOMAIN;
const buildSha = resolveBuildSha(process.env);
import { visualizer } from "rollup-plugin-visualizer";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import createHtmlPlugin from "vite-plugin-simple-html";

// https://vitejs.dev/config/
export default defineConfig({
  server: {
    port: 5173,
    host: true,
  },
  plugins: [
    {
      name: "app-build-version",
      transformIndexHtml() {
        return [
          {
            tag: "meta",
            attrs: { name: "crm-build", content: buildSha },
            injectTo: "head",
          },
        ];
      },
      generateBundle() {
        this.emitFile({
          type: "asset",
          fileName: "version.json",
          source: JSON.stringify({ build: buildSha }),
        });
      },
    },
    // WebKit may remember a failed module URL even across reloads. On a
    // recovery launch only, refetch the chunks without duplicating the entry
    // module (which owns the Supabase client and the sign-in handler).
    mobileStart && {
      name: "phone-start-retry",
      transformIndexHtml: {
        order: "post",
        handler(_html, ctx) {
          const urls = Object.values(ctx.bundle ?? {})
            .filter((file) => file.type === "chunk" && !file.isEntry)
            .map((file) => "./" + file.fileName);
          if (!urls.length) return;
          return [
            {
              tag: "link",
              attrs: {
                rel: "preconnect",
                href: "https://" + deploymentTarget.projectRef + ".supabase.co",
                crossorigin: "anonymous",
              },
              injectTo: "head-prepend",
            },
            {
              tag: "script",
              injectTo: "head-prepend",
              children: `(function () {
              try {
                if (!sessionStorage.getItem("romiku:preview-start:${buildSha}")) return;
                const imports = {};
                const retry = "?retry=" + Date.now();
                for (const url of ${JSON.stringify(urls)}) imports[url] = url + retry;
                const map = document.createElement("script");
                map.type = "importmap";
                map.textContent = JSON.stringify({imports});
                document.head.appendChild(map);
              } catch { /* Standard module URLs remain available. */ }
            })();`,
            },
          ];
        },
      },
    },
    react(),
    tailwindcss(),
    visualizer({
      open: process.env.NODE_ENV !== "CI",
      filename: "./dist/stats.html",
    }),
    createHtmlPlugin({
      minify: true,
      inject: {
        data: {
          mainScript: mobileStart ? "src/preview.ts" : "src/main.tsx",
          previewLogin: mobileStart
            ? readFileSync(
                path.resolve(__dirname, "src/previewLogin.html"),
                "utf8",
              ).replace(
                " · 独立预览",
                deploymentTarget.environment === "preview" ? " · 独立预览" : "",
              )
            : "",
        },
      },
    }),
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      workbox: {
        importScripts: ["/romiku-push.js"],
        clientsClaim: true,
        skipWaiting: false,
        // Navigation fallback serves precached index.html cache-first forever.
        // Let navigations revalidate the app shell instead.
        navigateFallback: null,
        runtimeCaching: [
          { urlPattern: /\/version\.json$/, handler: "NetworkOnly" },
          {
            urlPattern: ({ request }) => request.mode === "navigate",
            handler: "NetworkFirst",
            options: {
              cacheName: "romiku-app-shell",
              networkTimeoutSeconds: mobileStart ? 1 : 5,
            },
          },
        ],
        // The phone only needs its entry and workspace. The desktop CRM,
        // document renderers and build reports must not delay installation.
        globPatterns: mobileStart
          ? [
              "assets/{index,previewWorkbench,AppUpdate,PhoneFrame}-*.{js,css}",
              "appIcon/{192,512}.png",
              "assets/inter-latin-wght-normal-*.woff2",
            ]
          : ["**/*.{js,css,html,ico,png,svg,woff,woff2}"],
        globIgnores: ["index.html", "**/noto-sans-sc-*"],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024, // 5 MiB
      },
      manifest: false, // Use existing manifest.json from public/
    }),
  ],
  define: {
    "import.meta.env.VITE_APP_BUILD_SHA": JSON.stringify(buildSha),
    "import.meta.env.VITE_DEPLOYMENT_ENV": JSON.stringify(
      deploymentTarget?.environment ?? "development",
    ),
    "import.meta.env.VITE_SUPABASE_PROJECT_REF": JSON.stringify(
      deploymentTarget?.projectRef ?? null,
    ),
    ...(process.env.NODE_ENV === "production" && process.env.VITE_SUPABASE_URL
      ? {
          "import.meta.env.VITE_IS_DEMO": JSON.stringify(
            process.env.VITE_IS_DEMO,
          ),
          "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(
            process.env.VITE_SUPABASE_URL,
          ),
          "import.meta.env.VITE_SB_PUBLISHABLE_KEY": JSON.stringify(
            process.env.VITE_SB_PUBLISHABLE_KEY,
          ),
          "import.meta.env.VITE_INBOUND_EMAIL": JSON.stringify(
            process.env.VITE_INBOUND_EMAIL,
          ),
          "import.meta.env.VITE_ATTACHMENTS_BUCKET": JSON.stringify(
            process.env.VITE_ATTACHMENTS_BUCKET,
          ),
        }
      : {}),
  },
  base: "./",
  esbuild: {
    keepNames: true,
  },
  build: {
    sourcemap: true,
  },
  resolve: {
    preserveSymlinks: true,
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
