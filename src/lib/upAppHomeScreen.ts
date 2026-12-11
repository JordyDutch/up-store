/**
 * "Add to home screen" for the UP! mobile app.
 *
 * The UP! app's in-app browser injects an EIP-1193 provider (`window.lukso`)
 * and exposes `up_addHomeScreenApp`: the app asks the user to confirm, then
 * puts the app on their UP! home screen. Nothing is added without that tap.
 * See RPC_METHODS.md in universal-everything/universalprofile-mobile-app.
 */

export const ADD_HOME_SCREEN_APP_METHOD = "up_addHomeScreenApp";

export type HomeScreenAppResult = "added" | "already_added";

export type AddToHomeScreenOutcome =
  | HomeScreenAppResult
  | "declined"
  | "unsupported"
  | "failed";

interface Eip1193Provider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
}

declare global {
  interface Window {
    ReactNativeWebView?: { postMessage: (message: string) => void };
  }
}

const getInjectedProvider = (): Eip1193Provider | undefined => {
  if (typeof window === "undefined") return undefined;
  const provider = (window as unknown as { lukso?: unknown }).lukso;
  return provider &&
    typeof (provider as Eip1193Provider).request === "function"
    ? (provider as Eip1193Provider)
    : undefined;
};

/**
 * Whether the store runs as a page in the UP! app's browser: the app's
 * React Native WebView bridge plus its injected provider, in the top frame
 * (the app answers the main frame only, not a Grid iframe).
 */
export function isInUpAppBrowser(): boolean {
  if (typeof window === "undefined") return false;
  let isTopFrame = false;
  try {
    isTopFrame = window.top === window.self;
  } catch {
    isTopFrame = false;
  }
  return (
    isTopFrame &&
    typeof window.ReactNativeWebView?.postMessage === "function" &&
    !!getInjectedProvider()
  );
}

const errorCode = (error: unknown): number | undefined => {
  if (error && typeof error === "object" && "code" in error) {
    const code = Number((error as { code: unknown }).code);
    return Number.isFinite(code) ? code : undefined;
  }
  return undefined;
};

/**
 * Asks the UP! app to put the app on the user's home screen. Never throws:
 * "declined" when the user cancels (4001), "unsupported" for an app version
 * without the method (-32601 from the node, 4200), "failed" otherwise.
 */
export async function addToUpHomeScreen(app: {
  url: string;
  name: string;
}): Promise<AddToHomeScreenOutcome> {
  const provider = getInjectedProvider();
  if (!provider) return "unsupported";
  try {
    const result = await provider.request({
      method: ADD_HOME_SCREEN_APP_METHOD,
      params: [{ url: app.url, name: app.name }],
    });
    return result === "already_added" ? "already_added" : "added";
  } catch (error) {
    const code = errorCode(error);
    if (code === 4001) return "declined";
    if (code === 4200 || code === -32601) return "unsupported";
    return "failed";
  }
}

/** The tile name for the home screen: the part before ":" ("Phlox: Trade…" → "Phlox"). */
export function homeScreenAppName(displayName: string): string {
  const short = displayName.split(":")[0]?.trim();
  return short || displayName.trim();
}
