import NextAuth from "next-auth";

import { authBase } from "./auth.config";

/**
 * Sesión para el proxy (`src/proxy.ts`): **solo comprueba que el token está firmado y no ha caducado**, sin ir a la
 * base de datos. AT13b (v3.10): con la consulta de revocación aquí, cada petición de prefetch de un enlace leía `User`
 * (46 lecturas en una visita a `/training`).
 *
 * La revocación (versión de sesión, suspensión, cuenta borrada) se sigue comprobando en `auth.ts` → `currentSession`,
 * que usan el layout de `(app)` (`pageUser`, antes de pintar nada privado), cada página y cada API (`requireUser`; el
 * proxy nunca cubrió `/api`). Un token revocado pasa el proxy, pero el layout lo manda a `/login`. Por eso la
 * redirección «con sesión no se ve /login» vive en el layout de `(auth)` con la comprobación completa, no aquí
 * (aquí haría un bucle `/login` ↔ `/`). Lo vigila `src/test/proxy-auth.test.ts`.
 */
export const { auth: proxyAuth } = NextAuth({
  ...authBase,
  providers: [],
  callbacks: {
    jwt: ({ token }) => (token.id ? token : null),
  },
});
