import { google } from "googleapis";
import { getOAuthClient } from "./googleDrive";
import { googleData } from "./googleData.mjs";
import { apps } from "./googleApps.mjs";
import { action, social } from "./connections";
import { youtubeRead } from "./youtubeRead.mjs";

export function reader(user, uid) {
  let auth;
  return async ({ key, mode, filter }) => {
    if (Object.hasOwn(apps, key)) {
      if (!user.google_refresh_token) throw Error("missing");
      auth ||= getOAuthClient(user);
      if (key === "youtube" && mode !== "list")
        return youtubeRead(
          google.youtube({ version: "v3", auth }),
          mode,
          filter,
        );
      return googleData(auth, key, false, { metrics: true });
    }
    if (mode === "profile") {
      const { profile } = await social(uid, key, true);
      return { items: [[profile.label, null, profile.metrics]] };
    }
    return action(uid, key, "list", true);
  };
}
