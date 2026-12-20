"use client";

// Crop a new profile photo before upload: drag to move, pinch / wheel / slider to zoom, round preview
// (photos show as circles everywhere). Returns the square to keep, in the image's own pixels.

import { ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { CropRect } from "@/lib/push-client";
import { useT } from "./i18n-provider";

const VIEW = 280; // crop window, CSS px
const MAX_ZOOM = 4;

interface View {
  zoom: number;
  /** Image top-left inside the window, CSS px. */
  x: number;
  y: number;
}

function clampFor(size: { w: number; h: number } | null, v: View): View {
  if (!size) return v;
  const base = VIEW / Math.min(size.w, size.h);
  const zoom = Math.min(MAX_ZOOM, Math.max(1, v.zoom));
  const s = base * zoom;
  return {
    zoom,
    x: Math.min(0, Math.max(VIEW - size.w * s, v.x)),
    y: Math.min(0, Math.max(VIEW - size.h * s, v.y)),
  };
}

export function AvatarCropDialog({
  file,
  onCancel,
  onCrop,
}: {
  file: File | null;
  onCancel: () => void;
  onCrop: (file: File, crop: CropRect) => void;
}) {
  const { t } = useT();
  const [src, setSrc] = useState<string | null>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [view, setView] = useState<View>({ zoom: 1, x: 0, y: 0 });
  const cropRef = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);

  useEffect(() => {
    pointers.current.clear();
    pinch.current = null;
    if (!file) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- clear crop state when dialog closes
      setSrc(null);
      setSize(null);
      setLoadError(false);
      return;
    }
    const url = URL.createObjectURL(file);
    setSrc(url);
    setSize(null);
    setLoadError(false);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    const el = cropRef.current;
    if (!el || !size) return;
    const onWheel = (e: WheelEvent) => {
      if (e.deltaY === 0) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const cx = e.clientX - r.left;
      const cy = e.clientY - r.top;
      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      setView((v) => {
        const z = Math.min(MAX_ZOOM, Math.max(1, v.zoom * factor));
        const k = z / v.zoom;
        return clampFor(size, { zoom: z, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k });
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [size]);

  // Scale at zoom 1: the image just covers the window.
  const base = size ? VIEW / Math.min(size.w, size.h) : 1;

  /** Zoom keeping the point (cx, cy) of the window still (the center by default). */
  const zoomTo = (zoom: number, cx = VIEW / 2, cy = VIEW / 2) => {
    if (!Number.isFinite(zoom)) return;
    setView((v) => {
      const z = Math.min(MAX_ZOOM, Math.max(1, zoom));
      const k = z / v.zoom;
      return clampFor(size, { zoom: z, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k });
    });
  };

  const onLoad = (img: HTMLImageElement) => {
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (w <= 0 || h <= 0) {
      setSize(null);
      setLoadError(true);
      return;
    }
    const s = VIEW / Math.min(w, h);
    setLoadError(false);
    setSize({ w, h });
    setView({ zoom: 1, x: (VIEW - w * s) / 2, y: (VIEW - h * s) / 2 });
  };

  const local = (e: React.PointerEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (!size) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, local(e));
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      pinch.current = dist > 0 ? { dist, zoom: view.zoom } : null;
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev || !size) return;
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (!pinch.current) {
        if (dist > 0) pinch.current = { dist, zoom: view.zoom };
        return;
      }
      if (pinch.current.dist > 0 && dist > 0) {
        zoomTo((pinch.current.zoom * dist) / pinch.current.dist, (a.x + b.x) / 2, (a.y + b.y) / 2);
      }
    } else if (pointers.current.size === 1) {
      setView((v) => clampFor(size, { ...v, x: v.x + p.x - prev.x, y: v.y + p.y - prev.y }));
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      pinch.current = dist > 0 ? { dist, zoom: view.zoom } : null;
    } else {
      pinch.current = null;
    }
  };

  const save = () => {
    if (!file || !size) return;
    const s = base * view.zoom;
    const side = Math.min(VIEW / s, size.w, size.h);
    onCrop(file, {
      x: Math.max(0, Math.min(size.w - side, -view.x / s)),
      y: Math.max(0, Math.min(size.h - side, -view.y / s)),
      side,
    });
  };

  const s = base * view.zoom;
  return (
    <Dialog open={!!file} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t.settings.cropTitle}</DialogTitle>
        </DialogHeader>
        <div
          ref={cropRef}
          className="relative mx-auto touch-none select-none overflow-hidden rounded-lg bg-muted"
          style={{ width: VIEW, height: VIEW, cursor: size ? "grab" : "default" }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          {src && !loadError && (
            // eslint-disable-next-line @next/next/no-img-element -- a local object URL, not an optimizable asset
            <img
              src={src}
              alt=""
              draggable={false}
              onLoad={(e) => onLoad(e.currentTarget)}
              onError={() => {
                setSize(null);
                setLoadError(true);
              }}
              className="pointer-events-none absolute top-0 left-0 max-w-none origin-top-left"
              style={
                size
                  ? { width: size.w * s, height: size.h * s, transform: `translate(${view.x}px, ${view.y}px)` }
                  : { visibility: "hidden" }
              }
            />
          )}
          {loadError && (
            <p className="absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-destructive">
              {t.settings.cropLoadError}
            </p>
          )}
          {/* Round mask: the part outside the circle is dimmed. */}
          {!loadError && (
            <div className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_9999px_rgb(0_0_0/0.5)] ring-2 ring-white/80" />
          )}
        </div>
        <div className="flex items-center gap-3 px-1" dir="ltr">
          <ZoomOut className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <input
            type="range"
            min={1}
            max={MAX_ZOOM}
            step={0.01}
            value={view.zoom}
            disabled={!size || loadError}
            onChange={(e) => zoomTo(Number(e.target.value))}
            aria-label={t.settings.cropZoom}
            className="w-full accent-[var(--accent)]"
          />
          <ZoomIn className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </div>
        <p className="text-center text-xs text-muted-foreground">{t.settings.cropHint}</p>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onCancel}>
            {t.common.cancel}
          </Button>
          <Button onClick={save} disabled={!size}>
            {t.common.save}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
