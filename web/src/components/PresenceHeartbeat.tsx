"use client";

import { useEffect } from "react";

const HEARTBEAT_MS = 30_000;

/** Fire-and-forget close used on tab hide, unload and sign out. */
export function sendPresenceLeave() {
  if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
    navigator.sendBeacon("/api/presence/leave");
    return;
  }
  void fetch("/api/presence/leave", { method: "POST", keepalive: true }).catch(() => {});
}

/** Counts only time when a staff tab is actually visible. */
export default function PresenceHeartbeat() {
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;

    const beat = () => {
      if (document.visibilityState !== "visible") return;
      void fetch("/api/presence/heartbeat", { method: "POST", cache: "no-store" }).catch(() => {});
    };
    const start = () => {
      if (timer) return;
      beat();
      timer = setInterval(beat, HEARTBEAT_MS);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
      sendPresenceLeave();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") start();
      else stop();
    };

    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", sendPresenceLeave);
    return () => {
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", sendPresenceLeave);
    };
  }, []);

  return null;
}
