/**
 * Browser-only, idempotent initialization of the Visual Embed SDK.
 *
 * Every caller (the app-wide ThoughtSpotInit and each embed) goes through
 * `initThoughtSpot`, which runs the SDK's `init()` exactly once and hands every
 * caller the same promise. Embeds await it, so they never mount before `init()`
 * has been called, regardless of effect order on a deep link or refresh.
 */

const TOKEN_ROUTE = "/api/thoughtspot/token";
const INIT_TIMEOUT_MS = 30_000;
const SPOTTER_2026_11_RELEASE = { major: 26, minor: 11 } as const;

const BANKSY_ICON_SPRITE_URL =
  "https://raw.githubusercontent.com/thoughtspot/tse-hol-banking-analytics/main/public/icons/banking-01.svg";

const NAVY = "#0A1F44";
const NAVY_TEXT = "#12305F";
const WHITE = "#FFFFFF";
const BLACK = "#000000";
const LIGHT_BUTTON = "#E8EEF8";
const LIGHT_BUTTON_HOVER = "#D3DFF2";
const LIGHT_BUTTON_ACTIVE = "#BFD0EA";
const PRIMARY_BUTTON = "#1F4FA3";
const PRIMARY_BUTTON_HOVER = "#173E82";
const PRIMARY_BUTTON_ACTIVE = "#12305F";
const NAVY_PANEL = "#12305F";
const NAVY_PANEL_HOVER = "#1B427E";
const NAVY_PANEL_ACTIVE = "#235195";
const NAVY_BORDER = "#2B4C85";
const POSITIVE_CHANGE = "#0B6B2E";
const NEGATIVE_CHANGE = "#A61B1B";
const SQUARE_RADIUS = "0px";

/**
 * Customizations passed to init(), so they apply to every embed (Liveboard and
 * Spotter) before it renders. Only documented CSS variables are used.
 */
const EMBED_CUSTOMIZATIONS = {
  style: {
    customCSS: {
      variables: {
        // Shared by every embed, including Spotter.
        "--ts-var-root-background": NAVY,
        "--ts-var-root-color": WHITE,
        "--ts-var-button-border-radius": SQUARE_RADIUS,
        "--ts-var-button--icon-border-radius": SQUARE_RADIUS,
        "--ts-var-chip-border-radius": SQUARE_RADIUS,
        "--ts-var-button--primary-background": PRIMARY_BUTTON,
        "--ts-var-button--primary--hover-background": PRIMARY_BUTTON_HOVER,
        "--ts-var-button--primary--active-background": PRIMARY_BUTTON_ACTIVE,
        "--ts-var-button--primary-color": WHITE,
        "--ts-var-button--secondary-background": LIGHT_BUTTON,
        "--ts-var-button--secondary--hover-background": LIGHT_BUTTON_HOVER,
        "--ts-var-button--secondary--active-background": LIGHT_BUTTON_ACTIVE,
        "--ts-var-button--secondary-color": NAVY,
        "--ts-var-button--tertiary-background": LIGHT_BUTTON,
        "--ts-var-button--tertiary--hover-background": LIGHT_BUTTON_HOVER,
        "--ts-var-button--tertiary--active-background": LIGHT_BUTTON_ACTIVE,
        "--ts-var-button--tertiary-color": NAVY,
        "--ts-var-menu-background": WHITE,
        "--ts-var-menu-color": BLACK,
        "--ts-var-menu--hover-background": LIGHT_BUTTON,
        "--ts-var-menu-selected-text-color": NAVY,
        "--ts-var-dialog-body-background": WHITE,
        "--ts-var-dialog-body-color": BLACK,
        "--ts-var-dialog-header-background": WHITE,
        "--ts-var-dialog-header-color": BLACK,
        "--ts-var-dialog-footer-background": WHITE,
        // Spotter chat.
        "--ts-var-spotter-input-background": NAVY_PANEL,
        "--ts-var-spotter-prompt-background": NAVY_PANEL,
        "--ts-var-saved-chats-bg": NAVY,
        "--ts-var-saved-chats-text-color": WHITE,
        "--ts-var-saved-chats-title-color": WHITE,
        "--ts-var-saved-chats-section-title-color": WHITE,
        "--ts-var-saved-chats-border-color": NAVY_BORDER,
        "--ts-var-saved-chats-header-border": NAVY_BORDER,
        "--ts-var-saved-chats-footer-border": NAVY_BORDER,
        "--ts-var-saved-chats-btn-bg": PRIMARY_BUTTON,
        "--ts-var-saved-chats-btn-hover-bg": PRIMARY_BUTTON_HOVER,
        "--ts-var-saved-chats-conv-text-color": WHITE,
        "--ts-var-saved-chats-conv-hover-bg": NAVY_PANEL_HOVER,
        "--ts-var-saved-chats-conv-active-bg": NAVY_PANEL_ACTIVE,
        // Liveboard and visualizations.
        "--ts-var-liveboard-layout-background": NAVY,
        "--ts-var-liveboard-header-background": WHITE,
        "--ts-var-liveboard-header-font-color": BLACK,
        "--ts-var-liveboard-header-action-button-background": LIGHT_BUTTON,
        "--ts-var-liveboard-header-action-button-font-color": NAVY,
        "--ts-var-liveboard-header-action-button-hover-color": LIGHT_BUTTON_HOVER,
        "--ts-var-liveboard-header-action-button-active-color": LIGHT_BUTTON_ACTIVE,
        "--ts-var-liveboard-tile-background": WHITE,
        "--ts-var-liveboard-group-background": WHITE,
        "--ts-var-liveboard-group-title-font-color": BLACK,
        "--ts-var-liveboard-group-tile-background": WHITE,
        "--ts-var-liveboard-group-tile-title-font-color": BLACK,
        "--ts-var-viz-background": WHITE,
        "--ts-var-viz-title-color": BLACK,
        "--ts-var-viz-description-color": BLACK,
        "--ts-var-axis-title-color": BLACK,
        "--ts-var-liveboard-chip-background": LIGHT_BUTTON,
        "--ts-var-liveboard-chip-color": NAVY,
        "--ts-var-kpi-hero-color": NAVY,
        "--ts-var-kpi-comparison-color": NAVY_TEXT,
        "--ts-var-kpi-analyze-text-color": NAVY_TEXT,
        "--ts-var-kpi-positive-change-color": POSITIVE_CHANGE,
        "--ts-var-kpi-negative-change-color": NEGATIVE_CHANGE,
      },
    },
  },
  content: {
    strings: { Spotter: "Banksy" },
  },
  iconSpriteUrl: BANKSY_ICON_SPRITE_URL,
};

export class ThoughtSpotInitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ThoughtSpotInitError";
  }
}

export async function getAuthToken(): Promise<string> {
  const response = await fetch(TOKEN_ROUTE, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Token request failed: ${response.status}`);
  }
  const { token } = (await response.json()) as { token: string };
  return token;
}

function readHost(): string {
  return (process.env.NEXT_PUBLIC_THOUGHTSPOT_HOST ?? "")
    .trim()
    .replace(/^["']|["']$/g, "");
}

let initPromise: Promise<void> | undefined;

/**
 * Initializes the SDK once and resolves when authentication has succeeded.
 * Rejects with a ThoughtSpotInitError when configuration is missing or the
 * SDK reports that authentication failed (for example the token request).
 * A failed attempt is not cached, so a later caller can retry.
 */
export function initThoughtSpot(username: string): Promise<void> {
  if (initPromise) return initPromise;

  const attempt = startInit(username);
  initPromise = attempt;
  attempt.catch(() => {
    if (initPromise === attempt) initPromise = undefined;
  });
  return attempt;
}

async function startInit(username: string): Promise<void> {
  if (typeof window === "undefined") {
    throw new ThoughtSpotInitError(
      "ThoughtSpot can only be initialized in the browser.",
    );
  }
  const thoughtSpotHost = readHost();
  if (!thoughtSpotHost) {
    throw new ThoughtSpotInitError(
      "NEXT_PUBLIC_THOUGHTSPOT_HOST is not set, so ThoughtSpot cannot be loaded.",
    );
  }
  if (!username) {
    throw new ThoughtSpotInitError(
      "TS_USERNAME is not set, so ThoughtSpot cannot be loaded.",
    );
  }

  // Imported here because the SDK warns when loaded during server rendering.
  const { AuthStatus, AuthType, init } = await import(
    "@thoughtspot/visual-embed-sdk"
  );

  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () =>
        reject(new ThoughtSpotInitError("Timed out initializing ThoughtSpot.")),
      INIT_TIMEOUT_MS,
    );
    const settle = (finish: () => void) => {
      clearTimeout(timer);
      finish();
    };

    const emitter = init({
      thoughtSpotHost,
      authType: AuthType.TrustedAuthTokenCookieless,
      username,
      getAuthToken,
      customizations: EMBED_CUSTOMIZATIONS,
    });
    if (!emitter) {
      settle(() =>
        reject(new ThoughtSpotInitError("ThoughtSpot could not be initialized.")),
      );
      return;
    }
    emitter.on(AuthStatus.SDK_SUCCESS, () => settle(resolve));
    emitter.on(AuthStatus.FAILURE, () =>
      settle(() =>
        reject(
          new ThoughtSpotInitError(
            "ThoughtSpot authentication failed. The token request may have failed.",
          ),
        ),
      ),
    );
  });
}

/**
 * Whether the instance is release 26.11 or newer, which is required for
 * `spotterExperienceVersion: SPOTTER_2026_11`. Call only after
 * `initThoughtSpot` has resolved. Resolves to false if the release cannot be
 * read, so callers fall back to the older-instance configuration.
 */
export async function supportsSpotter202611(): Promise<boolean> {
  try {
    const { getSessionInfo } = await import("@thoughtspot/visual-embed-sdk");
    const { releaseVersion } = await getSessionInfo();
    const match = /^(\d+)\.(\d+)/.exec(releaseVersion);
    if (!match) return false;
    const major = Number(match[1]);
    const minor = Number(match[2]);
    return (
      major > SPOTTER_2026_11_RELEASE.major ||
      (major === SPOTTER_2026_11_RELEASE.major &&
        minor >= SPOTTER_2026_11_RELEASE.minor)
    );
  } catch {
    return false;
  }
}
