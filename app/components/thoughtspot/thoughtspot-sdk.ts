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
