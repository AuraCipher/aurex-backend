// Maps each supported app to its control method.
// When Aurex receives "open whatsapp" or "send message on telegram",
// this registry tells us HOW to control that app.
//
// - platform: Mobile device directives — for apps on the user's phone (Flutter MethodChannel)
// - api: Direct API integration — for services with official APIs
// - selenium: Browser automation — for desktop web apps

export type ControlMethod = "platform" | "api" | "selenium";

interface AppEntry {
  method: ControlMethod;
}

// Central registry — add new apps here as Aurex learns to control them.
// Each entry maps an app name to the method used to control it.
const appRegistry: Record<string, AppEntry> = {
  whatsapp: { method: "platform" },
  instagram: { method: "platform" },
  snapchat: { method: "platform" },
  facebook: { method: "platform" },
  youtube: { method: "platform" },
  linkedin: { method: "platform" },
  telegram: { method: "api" },
  discord: { method: "api" },
  pubg: { method: "platform" },
  clash_of_clans: { method: "platform" },
};

// Returns the control method for a given app, or null if unsupported
const getControlMethod = (appName: string): ControlMethod | null => {
  const entry = appRegistry[appName.toLowerCase()];
  return entry?.method ?? null;
};

// Returns all supported app names — used by the /supported-apps endpoint
const getSupportedApps = (): string[] => {
  return Object.keys(appRegistry);
};

// Returns the full registry with methods — lets the client show
// which method each app uses (useful for UI badges like "ADB" / "API")
const getRegistryDetails = (): Record<string, ControlMethod> => {
  const details: Record<string, ControlMethod> = {};
  for (const [app, entry] of Object.entries(appRegistry)) {
    details[app] = entry.method;
  }
  return details;
};

export { getControlMethod, getSupportedApps, getRegistryDetails };
