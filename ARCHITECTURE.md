# Architecture

TanStack Start renders routes per request in a Cloudflare Worker. Vite uses `@cloudflare/vite-plugin`; `cf deploy --prebuilt` deploys the Build Output (`.cloudflare/output`: server bundle, static assets and Worker config), which the plugin derives from `cloudflare.config.ts`. Routes are file-based. Base UI provides accessible dialog primitives. StyleX styles components and Style Dictionary compiles primitive and semantic CSS variables for light/dark themes.

Supabase is the backend. `src/lib/supabase/client.ts` is browser-only; `server.ts` creates one cookie-aware client per server request. Email/password and Google OAuth are available on `/login`. Google sign-in uses the browser Supabase PKCE client; the server route `/auth/callback` exchanges the code, forwards each session cookie, and redirects to a validated in-app path. Google credentials live in Supabase Auth, not in the Worker. Protected routes require a completed app-wide player profile; server functions repeat authorization on every read/write. `supabase/migrations` holds schema and RLS. The legacy notes starter table was dropped (`20261115100000_database_privilege_hardening`); it remains only in earlier migration history.

`src/i18n` creates one i18next instance per render; JSON translations live in `src/locales`. Workbox precaches static assets but does not cache authenticated documents. Vitest covers localization; Playwright verifies SSR and interactions. A `/deploy-preview` PR comment deploys a shared preview (separate Worker and Supabase project, [docs/preview-runbook.md](docs/preview-runbook.md)); Release Please gates production.

## Keeping pages current

A page never reads on a timer (PAF-423). It reads when it is opened, after the user's own action, on return to the foreground and on reconnect; a registration cutoff, League cutoff or review deadline passing on an open page causes one read with no follow-up. Another person's change, or a finished background job, shows on the next of those. A failed read is flagged stale and is not retried.

`src/lib/authoritative-refresh.ts` owns this: mounted readers (`useAuthoritativeRefresh`, `useRouteRefresh`) register with it, one return reads each of them once, and `rereadMounted()` reads them all on demand. Route data is re-read through `refreshRoute` (`src/lib/refresh-route.ts`), after commands too, so a failed re-read flags the page. Web Push is a notification only; it does not update open pages. `pnpm measure:requests` and `pnpm measure:approval` (`perf/`, outside every gate) measure request load and approval cost.

## Ownership and route/test boundaries

`src/features/<feature>/` owns feature-specific behavior; `src/components/ui/` owns reusable shared UI, and `src/lib/` owns shared infrastructure. `src/routes/` remains the thin TanStack route-entry layer. `src/routes/onboarding_.account.tsx` defines the standalone public `/onboarding/account` route. Its trailing-underscore opt-out parents it to the root instead of the guarded `/onboarding` route; that separation is deliberate. Automated tests live under `test/**` and `e2e/**`.
