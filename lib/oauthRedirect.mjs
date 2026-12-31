// Keep the authorization request and code exchange on the same registered origin.
export function googleRedirect(env = process.env) {
  if (env.MINIAPP_URL?.trim())
    return new URL("/api/drive/oauth-callback", env.MINIAPP_URL.trim()).href;
  return env.GOOGLE_REDIRECT_URI?.trim();
}
