import axios, { type InternalAxiosRequestConfig } from "axios";
import { toast } from "sonner";
import { useAuthStore, type User } from "@/lib/stores/auth-store";
import { useServerStatus } from "@/lib/stores/server-status-store";

const API_URL = process.env.NEXT_PUBLIC_API_URL;

if (!API_URL && process.env.NODE_ENV === "production") {
  // A prod bundle without this env var would silently hit the developer's
  // own machine — fail loudly so it gets caught immediately.
  console.error(
    "NEXT_PUBLIC_API_URL is not set. The app cannot reach the backend — " +
      "set it at build time (e.g. https://niyyatrade-backend.onrender.com/api/v1).",
  );
}

export const api = axios.create({
  baseURL: API_URL || "http://localhost:4000/api/v1",
  headers: {
    "Content-Type": "application/json",
  },
  // The free-tier API sleeps after 15 idle minutes; the first request then
  // waits for it to wake (up to about a minute) rather than failing at 15 s.
  timeout: 75_000,
  // Send the httpOnly session cookie (nt_auth) on same-site + CORS requests
  withCredentials: true,
});

// Cold-start detection for the "Waking the server" banner. A call slower
// than SLOW_MS only means "asleep" if nothing has answered recently: the
// host sleeps after 15 idle minutes, so a recent answer means it's awake.
const SLOW_MS = 3_000;
const AWAKE_WINDOW_MS = 10 * 60 * 1000;
let lastAnswerAt = 0;

type TimedConfig = InternalAxiosRequestConfig & {
  _wakeTimer?: ReturnType<typeof setTimeout>;
};

function serverAnswered(config?: TimedConfig) {
  clearTimeout(config?._wakeTimer);
  lastAnswerAt = Date.now();
  useServerStatus.getState().setWaking(false);
}

api.interceptors.request.use((config: TimedConfig) => {
  if (typeof window !== "undefined" && Date.now() - lastAnswerAt > AWAKE_WINDOW_MS) {
    const startedAt = Date.now();
    config._wakeTimer = setTimeout(() => {
      if (lastAnswerAt < startedAt) useServerStatus.getState().setWaking(true);
    }, SLOW_MS);
  }
  return config;
});

api.interceptors.response.use(
  (response) => {
    serverAnswered(response.config);
    return response;
  },
  (error) => {
    // An HTTP error is still an answer; a timeout or network error is not.
    if (error.response) serverAnswered(error.config);
    else clearTimeout((error.config as TimedConfig | undefined)?._wakeTimer);
    return Promise.reject(error);
  },
);

api.interceptors.request.use((config) => {
  if (typeof window !== "undefined") {
    const token = localStorage.getItem("auth_token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config as
      | ({ _retry?: boolean; url?: string; headers?: Record<string, string> } & Record<string, unknown>)
      | undefined;
    const isAuthCall =
      typeof original?.url === "string" && original.url.startsWith("/auth/");
    if (
      error.response?.status === 401 &&
      typeof window !== "undefined" &&
      localStorage.getItem("auth_token") &&
      !isAuthCall &&
      original &&
      !original._retry
    ) {
      // Single silent-renewal attempt: the httpOnly cookie may still be valid
      // even when the Bearer token is stale. Only then sign the user out.
      // (Guests have no local token, so this never fires for them.)
      original._retry = true;
      try {
        const { data } = await api.post<{ data: { user: User; token: string } }>(
          "/auth/refresh",
        );
        if (data?.data?.token) {
          const store = useAuthStore.getState();
          store.setAuth(data.data.user ?? store.user!, data.data.token);
          original.headers = {
            ...(original.headers ?? {}),
            Authorization: `Bearer ${data.data.token}`,
          };
          return api.request(original);
        }
      } catch {
        // Refresh failed — fall through to sign-out below.
      }
      // Only fires for expired/invalidated sessions — a failed login attempt
      // has no token and is surfaced inline by the auth forms instead.
      try {
        await api.post("/auth/logout");
      } catch {
        // Best effort — the local session is cleared regardless.
      }
      useAuthStore.getState().logout();
      toast.error("Your session has expired. Please sign in again.");
      const next = encodeURIComponent(
        window.location.pathname + window.location.search,
      );
      if (!window.location.pathname.startsWith("/login")) {
        window.location.assign(`/login?next=${next}`);
      }
    }

    const data = error.response?.data;
    // Backend envelope is { error: { message } }; ValidationPipe nests { message: [...] }
    const serverMessage =
      typeof data?.error?.message === "string"
        ? data.error.message
        : typeof data?.message === "string"
          ? data.message
          : Array.isArray(data?.message) && data.message.length > 0
            ? data.message[0]
            : undefined;

    if (serverMessage) {
      error.message = serverMessage;
    } else if (!error.response) {
      error.message = "Cannot reach the server. Check your connection and try again.";
    }

    return Promise.reject(error);
  }
);
