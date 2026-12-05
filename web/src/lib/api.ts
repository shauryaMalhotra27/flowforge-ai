const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4004";
const TOKEN_KEY = "flowforge_access_token";
const REFRESH_KEY = "flowforge_refresh_token";
const USER_KEY = "flowforge_user";

export interface StudioUser {
  id: string;
  workspaceId: string;
  email: string;
  fullName: string;
  role: string;
}

export function getApiBase() {
  return API_BASE;
}

export function getToken() {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function getStoredUser(): StudioUser | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StudioUser;
  } catch {
    return null;
  }
}

export function saveAuth(accessToken: string, refreshToken: string, user: StudioUser) {
  window.localStorage.setItem(TOKEN_KEY, accessToken);
  window.localStorage.setItem(REFRESH_KEY, refreshToken);
  window.localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearAuth() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(REFRESH_KEY);
  window.localStorage.removeItem(USER_KEY);
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(init.headers || {});
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json");

  const res = await fetch(`${API_BASE}/api/v1${path}`, { ...init, headers });
  if (res.status === 401 && typeof window !== "undefined") {
    clearAuth();
    window.location.href = "/login";
    throw new Error("Session expired");
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.message || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export async function loginStudio(email: string, password: string): Promise<StudioUser> {
  const res = await fetch(`${API_BASE}/api/v1/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.message || "Invalid login");
  }
  const data = await res.json();
  saveAuth(data.accessToken, data.refreshToken, data.user);
  return data.user as StudioUser;
}
