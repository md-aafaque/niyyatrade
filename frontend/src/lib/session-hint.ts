// First-party "signed in" hint, read by the route guard in src/proxy.ts.
//
// The API sets its own httpOnly session cookie (nt_auth), but on the API's
// domain: when the frontend and API are different sites (Vercel + Render),
// the frontend's proxy never sees that cookie. So the frontend keeps its own
// presence hint. It holds no credentials; /auth/me in the app layout still
// verifies the token.
export const SESSION_HINT_COOKIE = "nt_session";

// Matches the API's default JWT lifetime (JWT_EXPIRES_IN = 7d).
const MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

export function setSessionHint(signedIn: boolean): void {
  if (typeof document === "undefined") return;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  const value = signedIn ? `1; Max-Age=${MAX_AGE_SECONDS}` : "; Max-Age=0";
  document.cookie = `${SESSION_HINT_COOKIE}=${value}; Path=/; SameSite=Lax${secure}`;
}
