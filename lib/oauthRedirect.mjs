// Keep the authorization request and code exchange on the same registered origin.
export function googleRedirect(env = process.env) {
  // The registered Google Cloud project has one production callback.
  if (env.GOOGLE_CLIENT_ID?.trim().startsWith("525102280394-"))
    return "https://dnevnik-nine.vercel.app/api/drive/oauth-callback";
  if (env.MINIAPP_URL?.trim())
    return new URL("/api/drive/oauth-callback", env.MINIAPP_URL.trim()).href;
  return env.GOOGLE_REDIRECT_URI?.trim();
}
