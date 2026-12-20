// Browser-side Web Push helpers.

export type PushSupport = "supported" | "unsupported" | "ios-needs-install" | "denied";

export function pushSupport(): PushSupport {
  if (typeof window === "undefined") return "unsupported";
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone;
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return ios && !standalone ? "ios-needs-install" : "unsupported";
  }
  if (Notification.permission === "denied") return "denied";
  return "supported";
}

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!("serviceWorker" in navigator)) return null;
  const reg = await navigator.serviceWorker.getRegistration("/");
  return (await reg?.pushManager.getSubscription()) ?? null;
}

export async function subscribePush(): Promise<{ endpoint: string; p256dh: string; auth: string } | null> {
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!key) return null;
  if ((await Notification.requestPermission()) !== "granted") return null;
  const serverKey = urlBase64ToUint8Array(key);
  // An uncompressed P-256 public key is 65 bytes; anything else is a broken env value and the push service
  // would reject it with an unhelpful error.
  if (serverKey.length !== 65) throw new Error(`VAPID public key is ${serverKey.length} bytes, expected 65`);
  const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  // A subscription made with another key (keys rotated) can't receive our pushes: replace it.
  const oldKey = sub?.options.applicationServerKey;
  if (sub && oldKey && !sameBytes(new Uint8Array(oldKey), serverKey)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: serverKey });
  const json = sub.toJSON();
  return { endpoint: sub.endpoint, p256dh: json.keys?.p256dh ?? "", auth: json.keys?.auth ?? "" };
}

/** Unsubscribes this device; returns the endpoint so the server can delete its row. */
export async function unsubscribePush(): Promise<string | null> {
  const sub = await currentSubscription();
  if (!sub) return null;
  const endpoint = sub.endpoint;
  await sub.unsubscribe();
  return endpoint;
}

/**
 * The full photo, downscaled to WebP under the bucket's 200 KB limit, kept so the crop can be changed later.
 * null if the browser can't make one small enough (the crop still works; only re-cropping falls back).
 */
export async function toOriginalWebp(file: File): Promise<Blob | null> {
  const bitmap = await createImageBitmap(file);
  try {
    for (const max of [1280, 960, 720]) {
      const k = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bitmap.width * k);
      canvas.height = Math.round(bitmap.height * k);
      const ctx = canvas.getContext("2d")!;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", 0.8));
      if (!blob || blob.type !== "image/webp") return null; // no WebP encoder (old Safari)
      if (blob.size < 190_000) return blob;
    }
    return null;
  } finally {
    bitmap.close();
  }
}

/** Part of the image to keep, in the image's own pixels (orientation applied). */
export interface CropRect {
  x: number;
  y: number;
  side: number;
}

/** Crop (default: centered square) and resize an image file to a 256×256 WebP (~20 KB). */
export async function toAvatarWebp(file: File, crop?: CropRect): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const c = crop ?? { x: (bitmap.width - side) / 2, y: (bitmap.height - side) / 2, side };
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, c.x, c.y, c.side, c.side, 0, 0, 256, 256);
  bitmap.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", 0.82));
  if (!blob || blob.type !== "image/webp") {
    // Safari < 17 can't encode WebP: fall back to JPEG (the bucket accepts both, but we keep the .webp path).
    const jpg = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    if (!jpg) throw new Error("encode failed");
    return jpg;
  }
  return blob;
}
