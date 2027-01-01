import { google } from "googleapis";
import { googleRedirect } from "./oauthRedirect.mjs";
import { scopesFor } from "./googleApps.mjs";

export function googleClient(env = process.env) {
  return new google.auth.OAuth2(
    env.GOOGLE_CLIENT_ID?.trim(),
    env.GOOGLE_CLIENT_SECRET?.trim(),
    googleRedirect(env),
  );
}

export function googleLoginUrl(state, apps, env = process.env) {
  return googleClient(env).generateAuthUrl({
    access_type: "offline",
    include_granted_scopes: true,
    prompt: "select_account consent",
    scope: scopesFor(apps),
    state,
  });
}
