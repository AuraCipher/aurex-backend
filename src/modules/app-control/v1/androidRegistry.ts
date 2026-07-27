/**
 * Maps common app names to Android package names.
 * Used to generate PLATFORM_INTENT directives for the Flutter app.
 */
export const androidAppPackages: Record<string, string> = {
  whatsapp: "com.whatsapp",
  instagram: "com.instagram.android",
  snapchat: "com.snapchat.android",
  facebook: "com.facebook.katana",
  youtube: "com.google.android.youtube",
  linkedin: "com.linkedin.android",
  pubg: "com.tencent.ig",
  clash_of_clans: "com.supercell.clashofclans",
  spotify: "com.spotify.music",
  twitter: "com.twitter.android",
  x: "com.twitter.android",
  messenger: "com.facebook.orca",
  tiktok: "com.zhiliaoapp.musically",
  gmail: "com.google.android.gm",
  maps: "com.google.android.apps.maps",
  camera: "android.media.action.IMAGE_CAPTURE", // This is an action, but handled by the same system
};

/**
 * Returns the package name for a given app name, or null if unknown.
 */
export const getAndroidPackage = (appName: string): string | null => {
  return androidAppPackages[appName.toLowerCase()] || null;
};
