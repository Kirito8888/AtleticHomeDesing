/**
 * Configuración de sesión común a `auth.ts` (completa, con la base de datos) y a `auth-proxy.ts` (solo firma).
 * Credenciales → las sesiones deben ser JWT (Auth.js no persiste sesiones de credenciales).
 * 7 días, renovándose con el uso (updateAge por defecto: 24 h).
 */
export const authBase = {
  session: { strategy: "jwt" as const, maxAge: 7 * 24 * 60 * 60 },
  pages: { signIn: "/login" },
  trustHost: true,
};
