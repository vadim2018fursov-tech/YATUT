/* global __YATUT_DEPLOYMENT_ENV__ */
const PRODUCTION_SUPABASE_URL = "https://yqskwqahmkeiconsrhoy.supabase.co";
const PRODUCTION_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_v5dIgaWnA2cHe3d15jsoOQ_ub6gsx4W";
const DEVELOPMENT_PROJECT_REF = "arsneidymkshhwbhfedg";
const PRODUCTION_PROJECT_REF = "yqskwqahmkeiconsrhoy";

const deploymentEnvironment = typeof __YATUT_DEPLOYMENT_ENV__ === "string"
  ? __YATUT_DEPLOYMENT_ENV__
  : "local";

const configuredUrl = String(import.meta.env.VITE_SUPABASE_URL || "").trim().replace(/\/+$/, "");
const configuredKey = String(
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  ""
).trim();

const configuredProjectRef = (() => {
  if (!configuredUrl) return "";
  try {
    return new URL(configuredUrl).hostname.split(".")[0] || "";
  } catch {
    return "";
  }
})();

if (deploymentEnvironment === "preview" && configuredProjectRef !== DEVELOPMENT_PROJECT_REF) {
  throw new Error("YATUT Preview має бути підключений лише до YATUT-DEV Supabase. Перевірте Preview environment variables.");
}

if (deploymentEnvironment === "production" && configuredProjectRef && configuredProjectRef !== PRODUCTION_PROJECT_REF) {
  throw new Error("YATUT Production має бути підключений до Production Supabase project.");
}

export const SUPABASE_URL = configuredUrl || (
  deploymentEnvironment === "production" ? PRODUCTION_SUPABASE_URL : ""
);

export const SUPABASE_PUBLISHABLE_KEY = configuredKey || (
  deploymentEnvironment === "production" ? PRODUCTION_SUPABASE_PUBLISHABLE_KEY : ""
);

export const SUPABASE_ANON_KEY = SUPABASE_PUBLISHABLE_KEY;

export function assertSupabaseConfig() {
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
    throw new Error("Supabase не налаштований для цього середовища. Додайте VITE_SUPABASE_URL та VITE_SUPABASE_PUBLISHABLE_KEY.");
  }
}
