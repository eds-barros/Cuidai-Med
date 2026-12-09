import type { TokenResponse } from "./types";

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:8007/api/v1";

const ACCESS_KEY = "cuidaimed_access_token";
const REFRESH_KEY = "cuidaimed_refresh_token";
const CLINIC_KEY = "cuidaimed_active_clinic_id";

export class ApiError extends Error {
  status: number;
  detail: unknown;

  constructor(message: string, status: number, detail?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

export function getStoredTokens(): { accessToken: string | null; refreshToken: string | null } {
  if (typeof window === "undefined") return { accessToken: null, refreshToken: null };
  return {
    accessToken: window.localStorage.getItem(ACCESS_KEY),
    refreshToken: window.localStorage.getItem(REFRESH_KEY),
  };
}

export function storeTokens(accessToken: string, refreshToken: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(ACCESS_KEY, accessToken);
  window.localStorage.setItem(REFRESH_KEY, refreshToken);
}

export function clearTokens(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(ACCESS_KEY);
  window.localStorage.removeItem(REFRESH_KEY);
  window.localStorage.removeItem(CLINIC_KEY);
}

export function getStoredClinicId(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(CLINIC_KEY);
}

export function storeClinicId(clinicId: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(CLINIC_KEY, clinicId);
}

function extractErrorMessage(body: unknown, fallback: string): string {
  if (!body || typeof body !== "object") return fallback;
  const detail = (body as { detail?: unknown }).detail;
  if (typeof detail === "string") return detail;
  if (detail && typeof detail === "object" && "message" in detail) {
    return String((detail as { message: unknown }).message);
  }
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0] as { msg?: string };
    if (first?.msg) return first.msg;
  }
  return fallback;
}

let refreshPromise: Promise<TokenResponse | null> | null = null;

async function attemptTokenRefresh(): Promise<TokenResponse | null> {
  const { refreshToken } = getStoredTokens();
  if (!refreshToken) return null;

  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(`${API_BASE}/auth/refresh`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refresh_token: refreshToken }),
        });
        if (!res.ok) {
          clearTokens();
          return null;
        }
        const data = (await res.json()) as TokenResponse;
        storeTokens(data.access_token, data.refresh_token);
        return data;
      } catch {
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

export interface ApiFetchOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  clinicId?: string | null;
  skipAuth?: boolean;
}

export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const { body, clinicId, skipAuth = false, headers: customHeaders, ...rest } = options;

  const doRequest = async (accessToken: string | null) => {
    const headers = new Headers(customHeaders);
    if (body !== undefined && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    if (!skipAuth && accessToken) {
      headers.set("Authorization", `Bearer ${accessToken}`);
    }
    const resolvedClinic = clinicId ?? getStoredClinicId();
    if (!skipAuth && resolvedClinic) {
      headers.set("X-Clinic-Id", resolvedClinic);
    }

    return fetch(`${API_BASE}${path}`, {
      ...rest,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  };

  const { accessToken } = getStoredTokens();
  let res = await doRequest(accessToken);

  if (res.status === 401 && !skipAuth) {
    const refreshed = await attemptTokenRefresh();
    if (refreshed?.access_token) {
      res = await doRequest(refreshed.access_token);
    }
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const contentType = res.headers.get("content-type") || "";
  const data = contentType.includes("application/json") ? await res.json() : null;

  if (!res.ok) {
    throw new ApiError(
      extractErrorMessage(data, `Erro na comunicação com o servidor (HTTP ${res.status}).`),
      res.status,
      (data as { detail?: unknown } | null)?.detail ?? data
    );
  }

  return data as T;
}
