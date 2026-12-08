// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import api from "@/lib/api-client";

export const PUSH_CATEGORIES = [
  "mentions",
  "comments",
  "pageUpdates",
  "tasks",
  "feedback",
  "readConfirm",
  "access",
  "reviews",
  "system",
  "other",
] as const;

export type PushCategory = (typeof PUSH_CATEGORIES)[number];

export interface IPushSettings {
  categories: Record<PushCategory, boolean>;
  skipWhenOnline: boolean;
  hideContent: boolean;
  quietFrom: string | null;
  quietTo: string | null;
}

export interface IPushDevice {
  id: string;
  kind: "web" | "app";
  label: string | null;
  createdAt: string;
  lastUsedAt: string | null;
  paired: boolean;
  /** Abo dieses Browsers */
  current: boolean;
}

export interface IPushInfo {
  enabled: boolean;
  publicKey: string | null;
  settings: IPushSettings;
  timezone: string | null;
  devices: IPushDevice[];
}

async function post<T>(url: string, body?: unknown): Promise<T> {
  const req = await api.post<T>(url, body);
  return req.data;
}

export const pushInfoKey = ["lt4-push-info"];

export const getPushInfo = (endpoint?: string) =>
  post<IPushInfo>("/lt4-push/info", endpoint ? { endpoint } : {});
export const savePushSettings = (settings: IPushSettings) =>
  post<IPushSettings>("/lt4-push/settings", { settings });
export const subscribePush = (body: {
  endpoint: string;
  p256dh: string;
  auth: string;
  label?: string;
}) => post<{ id: string }>("/lt4-push/subscribe", body);
export const unsubscribePush = (endpoint: string) =>
  post("/lt4-push/unsubscribe", { endpoint });
export const removePushDevice = (id: string) =>
  post("/lt4-push/devices/remove", { id });
export const sendPushTest = () =>
  post<{ web: number; apps: number }>("/lt4-push/test");
export const createPairCode = () =>
  post<{ code: string; expiresAt: string; serverUrl: string }>(
    "/lt4-push/pair-code",
  );
