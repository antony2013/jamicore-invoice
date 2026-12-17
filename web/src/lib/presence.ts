import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { staff, staffPresenceSessions } from "@/db/schema";

export const ONLINE_WINDOW_MS = 5 * 60 * 1000; // Online = active within 5 min

// A heartbeat is sent every 30s while the tab is visible. Count at most a
// minute past the last one so a crashed tab never inflates the stored span.
const HEARTBEAT_GRACE_SECONDS = 60;
export const PRESENCE_TZ = process.env.JOB_NUMBER_TZ || "Asia/Colombo";

/** Fire-and-forget presence heartbeat. Never blocks the request, never throws. */
export function touchPresence(staffId: string | undefined | null) {
  if (!staffId) return;
  void db
    .update(staff)
    .set({ lastSeenAt: new Date() })
    .where(
      and(
        eq(staff.id, staffId),
        or(isNull(staff.lastSeenAt), lt(staff.lastSeenAt, sql`now() - interval '60 seconds'`))
      )
    )
    .catch((err) => console.error("[presence] heartbeat failed:", err));
}

/** Shared formatter for "x min ago" labels (server + client safe). */
export function presenceLabel(lastSeenAt: Date | string | null | undefined, now = Date.now()): string {
  if (!lastSeenAt) return "Never active";
  const ms = now - new Date(lastSeenAt).getTime();
  if (ms < 0) return "Online";
  if (ms < ONLINE_WINDOW_MS) return "Online";
  const mins = Math.floor(ms / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function rowsOf<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  const rows = (result as { rows?: T[] } | null)?.rows;
  return Array.isArray(rows) ? rows : [];
}

/** Opens/extends a visible-time session; a >5 min gap starts a new session. */
export async function recordPresenceHeartbeat(staffId: string) {
  const now = new Date();
  await db.transaction(async (tx) => {
    // One open session per account even with concurrent tabs/heartbeats.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'presence:' + staffId}))`);
    const [open] = await tx
      .select({ id: staffPresenceSessions.id, lastSeenAt: staffPresenceSessions.lastSeenAt })
      .from(staffPresenceSessions)
      .where(
        and(eq(staffPresenceSessions.staffId, staffId), isNull(staffPresenceSessions.endedAt))
      )
      .limit(1);

    if (open) {
      if (now.getTime() - open.lastSeenAt.getTime() <= ONLINE_WINDOW_MS) {
        await tx
          .update(staffPresenceSessions)
          .set({ lastSeenAt: now })
          .where(eq(staffPresenceSessions.id, open.id));
        return;
      }
      await tx
        .update(staffPresenceSessions)
        .set({ endedAt: open.lastSeenAt })
        .where(eq(staffPresenceSessions.id, open.id));
    }
    await tx
      .insert(staffPresenceSessions)
      .values({ staffId, startedAt: now, lastSeenAt: now });
  });
}

/** Closes the open session on tab hide / page unload / sign out. */
export async function recordPresenceLeave(staffId: string) {
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'presence:' + staffId}))`);
    await tx
      .update(staffPresenceSessions)
      .set({ endedAt: sql`greatest(${staffPresenceSessions.lastSeenAt}, now())` })
      .where(
        and(eq(staffPresenceSessions.staffId, staffId), isNull(staffPresenceSessions.endedAt))
      );
  });
}

export type PresenceSummary = {
  onlineSecondsToday: number;
  onlineSecondsTotal: number;
  currentSessionStartedAt: string | null;
};

/** Totals per staffer, day boundary measured in the business timezone. */
export async function getPresenceSummaries(): Promise<Record<string, PresenceSummary>> {
  const raw = await db.execute(sql`
    WITH spans AS (
      SELECT staff_id, started_at,
             least(coalesce(ended_at, now()), last_seen_at + ${sql.raw(`interval '${HEARTBEAT_GRACE_SECONDS} seconds'`)} ) AS effective_end
      FROM staff_presence_sessions
    ),
    bounds AS (
      SELECT (date_trunc('day', now() AT TIME ZONE ${PRESENCE_TZ}) AT TIME ZONE ${PRESENCE_TZ}) AS day_start
    )
    SELECT s.staff_id AS "staffId",
      COALESCE(SUM(GREATEST(0, EXTRACT(EPOCH FROM (s.effective_end - s.started_at)))), 0)::int AS "totalSeconds",
      COALESCE(SUM(GREATEST(0, EXTRACT(EPOCH FROM
        LEAST(s.effective_end, b.day_start + interval '1 day') - GREATEST(s.started_at, b.day_start)
      ))), 0)::int AS "todaySeconds"
    FROM spans s CROSS JOIN bounds b
    GROUP BY s.staff_id
  `);
  const open = await db.execute(sql`
    SELECT staff_id AS "staffId", started_at AS "startedAt"
    FROM staff_presence_sessions
    WHERE ended_at IS NULL AND last_seen_at >= now() - interval '5 minutes'
  `);
  const openByStaff = new Map(
    rowsOf<{ staffId: string; startedAt: Date | string }>(open).map((r) => [
      r.staffId,
      new Date(r.startedAt).toISOString(),
    ])
  );

  const result: Record<string, PresenceSummary> = {};
  for (const r of rowsOf<{ staffId: string; totalSeconds: number; todaySeconds: number }>(raw)) {
    result[r.staffId] = {
      onlineSecondsToday: Number(r.todaySeconds) || 0,
      onlineSecondsTotal: Number(r.totalSeconds) || 0,
      currentSessionStartedAt: openByStaff.get(r.staffId) ?? null,
    };
  }
  for (const [staffId, startedAt] of openByStaff) {
    result[staffId] ??= {
      onlineSecondsToday: 0,
      onlineSecondsTotal: 0,
      currentSessionStartedAt: startedAt,
    };
  }
  return result;
}

export type PresenceDay = {
  date: string;
  seconds: number;
  sessions: number;
  firstIn: string;
  lastOut: string;
};

/** Date-wise visible-time breakdown; sessions crossing midnight are split. */
export async function getPresenceHistory(
  staffId: string,
  days = 30
): Promise<{ days: number; totalSeconds: number; rows: PresenceDay[] }> {
  const raw = await db.execute(sql`
    WITH spans AS (
      SELECT id, started_at,
             least(coalesce(ended_at, now()), last_seen_at + ${sql.raw(`interval '${HEARTBEAT_GRACE_SECONDS} seconds'`)} ) AS effective_end
      FROM staff_presence_sessions
      WHERE staff_id = ${staffId} AND started_at >= now() - (${days}::int * interval '1 day')
    ),
    buckets AS (
      SELECT s.id, s.started_at, s.effective_end,
             generate_series(
               date_trunc('day', s.started_at AT TIME ZONE ${PRESENCE_TZ}),
               date_trunc('day', s.effective_end AT TIME ZONE ${PRESENCE_TZ}),
               interval '1 day'
             ) AS day
      FROM spans s
      WHERE s.effective_end > s.started_at
    )
    SELECT to_char(b.day, 'YYYY-MM-DD') AS "date",
      SUM(GREATEST(0, EXTRACT(EPOCH FROM
        LEAST(b.effective_end, (b.day + interval '1 day') AT TIME ZONE ${PRESENCE_TZ})
        - GREATEST(b.started_at, b.day AT TIME ZONE ${PRESENCE_TZ})
      )))::int AS "seconds",
      COUNT(DISTINCT b.id)::int AS "sessions",
      to_char(MIN(GREATEST(b.started_at, b.day AT TIME ZONE ${PRESENCE_TZ})) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "firstIn",
      to_char(MAX(LEAST(b.effective_end, (b.day + interval '1 day') AT TIME ZONE ${PRESENCE_TZ})) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "lastOut"
    FROM buckets b
    GROUP BY b.day
    ORDER BY b.day DESC
  `);
  const rows = rowsOf<PresenceDay>(raw).map((r) => ({
    ...r,
    seconds: Number(r.seconds) || 0,
    sessions: Number(r.sessions) || 0,
  }));
  return {
    days,
    totalSeconds: rows.reduce((sum, r) => sum + r.seconds, 0),
    rows,
  };
}
