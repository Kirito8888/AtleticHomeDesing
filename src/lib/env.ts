import "server-only";
import { z } from "zod";

// Variables de servidor validadas una sola vez. Las opcionales (Gemini, OFF)
// no rompen el arranque: los endpoints que las necesitan devuelven 503.
const schema = z.object({
  DATABASE_URL: z.string().min(1),
  AUTH_SECRET: z.string().min(1).optional(),
  // Debe ser la URL pública completa (https://…). Sin esquema, Auth.js falla con "Invalid URL".
  AUTH_URL: z
    .string()
    .regex(/^https?:\/\/[^/\s]+\/?$/, "AUTH_URL debe ser una URL completa, p.ej. https://lifeos.midominio.es")
    .optional(),
  // v3.0 D · Fecha (AAAA-MM-DD) desde la que ADMIN y COACH necesitan verificación en dos pasos. Sin ella solo se avisa.
  STAFF_2FA_REQUIRED_FROM: z
    .preprocess((v) => (v === "" ? undefined : v), z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "STAFF_2FA_REQUIRED_FROM debe ser AAAA-MM-DD")
    .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), "STAFF_2FA_REQUIRED_FROM no es una fecha válida")
      .optional()),
  // v3.0 D · Proxies de confianza delante de la web (0-5): decide qué entrada de X-Forwarded-For es la IP real.
  TRUSTED_PROXY_HOPS: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().int().min(0).max(5).default(1)),
  // Registro de cuentas nuevas. Por defecto cerrado; el primer usuario siempre puede registrarse.
  ALLOW_REGISTRATION: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  // Tareas programadas (suscripciones diarias, coach semanal) dentro del contenedor web.
  SCHEDULER_ENABLED: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  // Clave para cifrar los secretos de 2FA en la BD (32 bytes en base64: openssl rand -base64 32).
  // Sin ella no se puede activar la verificación en dos pasos.
  TOTP_ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, "base64").length === 32, "TOTP_ENCRYPTION_KEY debe ser 32 bytes en base64 (openssl rand -base64 32)")
    .optional(),
  // Clave para cifrar datos de salud especialmente sensibles (ciclo menstrual). Opcional:
  // si no está, se usa TOTP_ENCRYPTION_KEY. Mismo formato (openssl rand -base64 32).
  DATA_ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, "base64").length === 32, "DATA_ENCRYPTION_KEY debe ser 32 bytes en base64 (openssl rand -base64 32)")
    .optional(),
  // v1.7 · Rotación: la clave ANTERIOR, solo mientras se vuelve a cifrar todo con la nueva
  // (Estado del servidor → «Volver a cifrar con la clave nueva»). Después, se quita.
  DATA_ENCRYPTION_KEY_PREVIOUS: z
    .string()
    .refine((v) => Buffer.from(v, "base64").length === 32, "DATA_ENCRYPTION_KEY_PREVIOUS debe ser 32 bytes en base64")
    .optional(),
  TOTP_ENCRYPTION_KEY_PREVIOUS: z
    .string()
    .refine((v) => Buffer.from(v, "base64").length === 32, "TOTP_ENCRYPTION_KEY_PREVIOUS debe ser 32 bytes en base64")
    .optional(),
  // v1.7 · Datos del responsable para la política de privacidad y el aviso legal (públicos en
  // /legal/…). Sin ellos, las páginas dicen que es una instalación personal sin terceros.
  LEGAL_NAME: z.string().max(120).optional(),
  LEGAL_EMAIL: z.string().email().optional(),
  LEGAL_NIF: z.string().max(20).optional(),
  LEGAL_ADDRESS: z.string().max(200).optional(),
  // Notificaciones push (Web Push / VAPID). Generar con: npx web-push generate-vapid-keys
  // Sin ellas la app funciona igual, solo sin notificaciones.
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  // Contacto para el servicio de push: mailto:tu@email o https://tu-dominio
  VAPID_SUBJECT: z.string().regex(/^(mailto:|https:\/\/)/, "VAPID_SUBJECT debe empezar por mailto: o https://").optional(),
  // Cuota de almacenamiento de apuntes por usuario. Tope de 5 GB (5120): un valor mayor se recorta
  // (lib/study/quota.ts); uno menor lo baja si el disco es pequeño.
  UPLOAD_QUOTA_MB: z.coerce.number().int().positive().default(5120),
  /** v2.6 · Pausa (ms) entre llamadas de IA al generar el paquete de un tema: sirve para no pasar el límite por minuto del nivel gratuito. */
  STUDY_PACK_MIN_INTERVAL_MS: z.coerce.number().int().min(0).max(120_000).default(0),
  // v1.9 · Opcional: clave de Gemini del servidor, de respaldo para quien no tenga su propia IA (Ajustes → IA).
  GEMINI_API_KEY: z.string().optional(),
  // v2.7 · Servidor de IA local (llama.cpp, API compatible con OpenAI) en otro equipo de la red. Si está definido,
  // va primero y Gemini/la IA de cada usuaria quedan de respaldo. Solo servidor: nunca NEXT_PUBLIC_.
  LOCAL_AI_BASE_URL: z.string().url().optional(),
  LOCAL_AI_KEY: z.string().optional(),
  LOCAL_AI_MODEL: z.string().default("qwen36"),
  LOCAL_AI_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(900_000).default(300_000),
  // L1 · Solo IA local: ninguna petición de IA (chat, embeddings, pruebas de conexión) sale a proveedores externos,
  // aunque haya claves guardadas o GEMINI_API_KEY. Las claves guardadas se conservan sin usarse.
  LOCAL_AI_ONLY: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  // v1.9 · URL de modelos locales que los usuarios pueden elegir (Ollama, LM Studio, vLLM…), separadas por comas.
  // p. ej. http://ollama:11434/v1. Cualquier otra URL debe ser https y pública.
  AI_LOCAL_BASE_URLS: z.string().optional(),
  // v1.9 · Avisos de la vigilancia interna a la administración por Telegram (opcional). Crea un bot con
  // @BotFather y pon aquí su token y el id de tu chat. Nada más sale del servidor.
  TELEGRAM_BOT_TOKEN: z.string().regex(/^\d+:[\w-]{20,}$/, "TELEGRAM_BOT_TOKEN no tiene el formato 123456:ABC…").optional(),
  TELEGRAM_ADMIN_CHAT_ID: z.string().regex(/^-?\d+$/, "TELEGRAM_ADMIN_CHAT_ID debe ser un número").optional(),
  TELEGRAM_API_URL: z.string().url().default("https://api.telegram.org"),
  GEMINI_CHAT_MODEL: z.string().default("gemini-2.5-flash"),
  GEMINI_EMBEDDING_MODEL: z.string().default("gemini-embedding-001"),
  GEMINI_EMBEDDING_DIM: z.coerce.number().int().positive().default(768),
  OFF_BASE_URL: z.string().url().default("https://es.openfoodfacts.org"),
  OFF_USER_AGENT: z.string().default("Atlenza/1.10 (uso personal)"),
  // v1.10 · Catálogo local de marcas españolas desde OpenFoodFacts (semanal). Marcas separadas por comas.
  OFF_SYNC_ENABLED: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  OFF_SYNC_BRANDS: z.string().optional(),
  // v1.10 · Strava: app propia (gratis en strava.com/settings/api). Callback: <AUTH_URL>/api/strava/callback
  STRAVA_CLIENT_ID: z.string().regex(/^\d+$/, "STRAVA_CLIENT_ID es un número").optional(),
  STRAVA_CLIENT_SECRET: z.string().min(10).optional(),
  STRAVA_BASE_URL: z.string().url().default("https://www.strava.com"),
  // v3.19 · Copias cifradas a Google Drive (opcional). Cliente OAuth propio, tipo «Aplicación web»; redirección: <AUTH_URL>/api/admin/backups/drive/callback
  // Vacías (como en .env.example) = sin configurar
  GOOGLE_DRIVE_CLIENT_ID: z.string().optional().transform((v) => v || undefined),
  GOOGLE_DRIVE_CLIENT_SECRET: z.string().optional().transform((v) => v || undefined),
  UPLOAD_DIR: z.string().default("./uploads"),
});

export type Env = z.infer<typeof schema>;

// Valores de ejemplo (.env.example, documentación) que nunca deben llegar a un servidor público.
const PLACEHOLDERS = new Set(["change-me", "changeme", "secret", "dev", "test", "password"]);
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * En producción con una URL pública, rechaza la configuración insegura: AUTH_URL sin https, AUTH_SECRET
 * ausente, corto o de ejemplo y la contraseña de ejemplo de la BD. Con AUTH_URL en localhost (CI, E2E,
 * pruebas en la propia máquina) o durante `next build` no se exige, para no romper el build ni las pruebas.
 */
function productionIssues(v: Env, source: Record<string, string | undefined>): string[] {
  if (source.NODE_ENV !== "production" || source.NEXT_PHASE === "phase-production-build") return [];
  // v3.0 D (V3-S05): sin AUTH_SECRET no se arranca, ni siquiera con AUTH_URL local
  if (!v.AUTH_SECRET) return ["Falta AUTH_SECRET (openssl rand -base64 32)"];
  const url = v.AUTH_URL ? new URL(v.AUTH_URL) : null;
  if (url && LOCAL_HOSTS.has(url.hostname)) return [];
  const issues: string[] = [];
  if (!url) issues.push("Falta AUTH_URL: pon la URL pública con https://");
  else if (url.protocol !== "https:") issues.push("AUTH_URL debe usar https:// en producción");
  const secret = v.AUTH_SECRET ?? "";
  if (secret.length < 32 || PLACEHOLDERS.has(secret.toLowerCase())) issues.push("AUTH_SECRET debe tener al menos 32 caracteres aleatorios (openssl rand -base64 32)");
  const dbPassword = (() => {
    try {
      return decodeURIComponent(new URL(v.DATABASE_URL).password);
    } catch {
      return "";
    }
  })();
  if (PLACEHOLDERS.has(dbPassword.toLowerCase())) issues.push("La contraseña de DATABASE_URL es la de ejemplo: cambia POSTGRES_PASSWORD");
  return issues;
}

/** Valida un conjunto de variables (puro: los tests le pasan el suyo). */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const v = schema.parse(source);
  const issues = productionIssues(v, source);
  if (issues.length) throw new Error(`Configuración insegura para producción:\n- ${issues.join("\n- ")}`);
  return v;
}

let cached: Env | undefined;

export function env(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
