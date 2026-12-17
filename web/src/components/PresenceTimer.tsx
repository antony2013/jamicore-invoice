"use client";

import { useEffect, useState } from "react";
import { formatDuration } from "@/lib/duration";

/** Live ticker for the currently open visible-time session. */
export default function PresenceTimer({ startedAt }: { startedAt: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <>{formatDuration((now - new Date(startedAt).getTime()) / 1000)}</>;
}
