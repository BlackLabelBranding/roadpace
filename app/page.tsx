"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { getBestDay, getMonthProjection, getRoadPaceTotals, getWeekPace, getYearProjection } from "../lib/analytics";
import { DEFAULT_SETTINGS, MAX_ACTIVE_GPS_POINTS } from "../lib/constants";
import { formatDateTime, formatDecimal, formatDuration, formatMiles, formatMoney, formatShortDate } from "../lib/format";
import { evaluateGpsSegment } from "../lib/geo";
import { exportRoadPaceJson, loadActiveTrip, loadSettings, loadTrips, saveActiveTrip, saveSettings, saveTrips } from "../lib/storage";
import type { ActiveTrip, CompletedTrip, GpsPoint, RoadPaceSettings } from "../lib/types";

type Tab = "dashboard" | "trips" | "analytics" | "settings";

type WakeLockSentinelLike = EventTarget & {
  released?: boolean;
  release(): Promise<void>;
};

type NavigatorWithWakeLock = Navigator & {
  wakeLock?: {
    request(type: "screen"): Promise<WakeLockSentinelLike>;
  };
};

const GPS_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  maximumAge: 5000,
  timeout: 20000
};

function createId(prefix: string): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

function toNumber(value: string, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function percent(value: number, goal: number): number {
  if (goal <= 0) return 0;
  return Math.max(0, Math.min(100, (value / goal) * 100));
}

function makeManualTrip(miles: number, payPerMile: number, note?: string): CompletedTrip {
  const now = Date.now();
  return {
    id: createId("trip"),
    source: "manual",
    startedAt: now,
    endedAt: now,
    miles,
    gross: miles * payPerMile,
    durationMs: 0,
    points: [],
    note: note?.trim() || undefined
  };
}

function getActiveDuration(activeTrip: ActiveTrip | null, now: number): number {
  if (!activeTrip) return 0;
  const currentPauseMs = activeTrip.status === "paused" && activeTrip.lastPausedAt ? now - activeTrip.lastPausedAt : 0;
  return Math.max(0, now - activeTrip.startedAt - activeTrip.pausedMs - currentPauseMs);
}

export default function RoadPacePage() {
  const [hydrated, setHydrated] = useState(false);
  const [tab, setTab] = useState<Tab>("dashboard");
  const [settings, setSettings] = useState<RoadPaceSettings>(DEFAULT_SETTINGS);
  const [trips, setTrips] = useState<CompletedTrip[]>([]);
  const [activeTrip, setActiveTrip] = useState<ActiveTrip | null>(null);
  const [manualMiles, setManualMiles] = useState("");
  const [manualNote, setManualNote] = useState("");
  const [gpsStatus, setGpsStatus] = useState("GPS idle");
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [wakeLockStatus, setWakeLockStatus] = useState("off");
  const [storageStatus, setStorageStatus] = useState("Checking saved records...");
  const [now, setNow] = useState(Date.now());

  const watchIdRef = useRef<number | null>(null);
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);

  function reportStorageFailure() {
    window.queueMicrotask(() => setStorageStatus("Storage full or blocked — export a backup now"));
  }

  useEffect(() => {
    setSettings(loadSettings());
    setTrips(loadTrips().sort((a, b) => b.endedAt - a.endedAt));
    const restoredActiveTrip = loadActiveTrip();
    if (restoredActiveTrip?.status === "running") {
      setActiveTrip({ ...restoredActiveTrip, status: "paused", lastPausedAt: Date.now() });
      setGpsStatus("Trip restored. Tap Resume to restart GPS.");
    } else {
      setActiveTrip(restoredActiveTrip);
    }
    setHydrated(true);
    setStorageStatus("Records saved on this device");
    if (navigator.storage?.persist) {
      void navigator.storage.persist();
    }
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    if (!saveSettings(settings)) setStorageStatus("Storage full or blocked — export a backup now");
  }, [hydrated, settings]);

  useEffect(() => {
    if (!hydrated) return;
    if (!saveTrips(trips)) setStorageStatus("Storage full or blocked — export a backup now");
  }, [hydrated, trips]);

  useEffect(() => {
    if (!hydrated) return;
    if (!saveActiveTrip(activeTrip)) setStorageStatus("Storage full or blocked — export a backup now");
  }, [hydrated, activeTrip]);

  async function requestWakeLock() {
    if (typeof navigator === "undefined") {
      setWakeLockStatus("unsupported");
      return;
    }

    const wakeLock = (navigator as NavigatorWithWakeLock).wakeLock;
    if (!wakeLock) {
      setWakeLockStatus("unsupported");
      return;
    }

    try {
      if (wakeLockRef.current && !wakeLockRef.current.released) return;
      wakeLockRef.current = await wakeLock.request("screen");
      setWakeLockStatus("on");
      wakeLockRef.current.addEventListener("release", () => setWakeLockStatus("off"));
    } catch {
      setWakeLockStatus("blocked");
    }
  }

  async function releaseWakeLock() {
    try {
      if (wakeLockRef.current && !wakeLockRef.current.released) {
        await wakeLockRef.current.release();
      }
    } catch {
      // Ignore release failures. The browser may have already released it.
    } finally {
      wakeLockRef.current = null;
      setWakeLockStatus("off");
    }
  }

  function stopGpsWatch() {
    if (watchIdRef.current !== null && typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }
    watchIdRef.current = null;
  }

  function handleGpsPosition(position: GeolocationPosition) {
    setGpsStatus("GPS tracking");
    setGpsError(null);

    setActiveTrip((current) => {
      if (!current || current.status !== "running") return current;

      const lat = position.coords.latitude;
      const lng = position.coords.longitude;
      const accuracy = Number.isFinite(position.coords.accuracy) ? position.coords.accuracy : null;
      const timestamp = position.timestamp || Date.now();
      const previous = current.points[current.points.length - 1];
      const point: GpsPoint = {
        id: createId("point"),
        lat,
        lng,
        accuracy,
        speed: position.coords.speed,
        heading: position.coords.heading,
        timestamp,
        distanceFromPreviousMiles: 0
      };

      if (accuracy !== null && accuracy > settings.maxAccuracyMeters) {
        setGpsStatus(`Waiting for stronger GPS (${Math.round(accuracy)}m accuracy)`);
        return current;
      }

      let distanceFromPreviousMiles = 0;
      if (previous) {
        const result = evaluateGpsSegment(
          previous,
          { lat, lng, accuracy, speed: position.coords.speed, timestamp },
          settings
        );
        if (!result.accepted) {
          // A long gap means the browser was suspended or GPS was paused. Use
          // the new fix as an anchor without drawing a fake line across the gap.
          if (result.reason === "timestamp") {
            const nextTrip = {
              ...current,
              points: [point],
              gpsPointCount: (current.gpsPointCount ?? current.points.length) + 1
            };
            if (!saveActiveTrip(nextTrip)) reportStorageFailure();
            return nextTrip;
          }
          if (result.reason === "too-slow" || result.reason === "drift") {
            setGpsStatus("GPS locked — waiting for driving movement");
          }
          return current;
        }
        distanceFromPreviousMiles = result.distanceMiles;
      }

      point.distanceFromPreviousMiles = distanceFromPreviousMiles;

      const points = [...current.points, point].slice(-MAX_ACTIVE_GPS_POINTS);
      const nextTrip = {
        ...current,
        points,
        gpsPointCount: (current.gpsPointCount ?? current.points.length) + 1,
        miles: current.miles + distanceFromPreviousMiles
      };
      if (!saveActiveTrip(nextTrip)) reportStorageFailure();
      return nextTrip;
    });
  }

  function handleGpsError(error: GeolocationPositionError) {
    const message = error.message || "Location failed. Check browser GPS permission.";
    setGpsError(message);
    setGpsStatus("GPS needs attention");
  }

  async function startGpsWatch() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsError("This browser does not support GPS tracking.");
      setGpsStatus("GPS unavailable");
      return;
    }

    if (watchIdRef.current !== null) return;
    await requestWakeLock();
    setGpsStatus("Starting GPS...");
    watchIdRef.current = navigator.geolocation.watchPosition(handleGpsPosition, handleGpsError, GPS_OPTIONS);
  }

  useEffect(() => {
    function onVisibilityChange() {
      if (document.visibilityState === "visible" && activeTrip?.status === "running") {
        void requestWakeLock();
      }
    }

    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [activeTrip?.status]);

  useEffect(() => {
    return () => {
      stopGpsWatch();
      void releaseWakeLock();
    };
  }, []);

  function startTrip() {
    if (activeTrip) return;

    const trip: ActiveTrip = {
      id: createId("active"),
      startedAt: Date.now(),
      status: "running",
      pausedMs: 0,
      miles: 0,
      points: [],
      gpsPointCount: 0
    };

    const saved = saveActiveTrip(trip);
    setActiveTrip(trip);
    setStorageStatus(saved ? "Live trip is being saved on this device" : "Storage full or blocked — export a backup now");
    setGpsError(null);
    setGpsStatus("Starting trip");
    void startGpsWatch();
  }

  function pauseTrip() {
    if (!activeTrip || activeTrip.status !== "running") return;
    stopGpsWatch();
    void releaseWakeLock();
    const pausedTrip = { ...activeTrip, status: "paused" as const, lastPausedAt: Date.now(), points: [] };
    setActiveTrip(pausedTrip);
    if (!saveActiveTrip(pausedTrip)) setStorageStatus("Storage full or blocked — export a backup now");
    setGpsStatus("Paused");
  }

  function resumeTrip() {
    if (!activeTrip || activeTrip.status !== "paused") return;
    const resumeAt = Date.now();
    const pausedMs = activeTrip.pausedMs + (activeTrip.lastPausedAt ? resumeAt - activeTrip.lastPausedAt : 0);
    const resumedTrip = { ...activeTrip, status: "running" as const, pausedMs, lastPausedAt: undefined, points: [] };
    setActiveTrip(resumedTrip);
    if (!saveActiveTrip(resumedTrip)) setStorageStatus("Storage full or blocked — export a backup now");
    setGpsStatus("Resuming GPS");
    void startGpsWatch();
  }

  function endTrip() {
    if (!activeTrip) return;
    const endedAt = Date.now();
    const durationMs = getActiveDuration(activeTrip, endedAt);
    const completed: CompletedTrip = {
      id: createId("trip"),
      source: "gps",
      startedAt: activeTrip.startedAt,
      endedAt,
      miles: activeTrip.miles,
      gross: activeTrip.miles * settings.payPerMile,
      durationMs,
      points: activeTrip.points,
      gpsPointCount: activeTrip.gpsPointCount ?? activeTrip.points.length,
      note: (activeTrip.gpsPointCount ?? activeTrip.points.length) === 0 ? "No GPS points captured" : undefined
    };

    // Completed records only need their totals. Persist synchronously before
    // clearing the active trip so an immediate tab close cannot lose the run.
    completed.points = [];
    const nextTrips = [completed, ...trips].sort((a, b) => b.endedAt - a.endedAt);
    const tripSaved = saveTrips(nextTrips);
    const activeCleared = saveActiveTrip(null);

    stopGpsWatch();
    void releaseWakeLock();
    setTrips(nextTrips);
    setActiveTrip(null);
    setGpsStatus(tripSaved && activeCleared ? "Trip saved" : "Trip ended — save failed");
    setStorageStatus(tripSaved && activeCleared ? "Trip saved on this device" : "Storage full or blocked — export a backup now");
  }

  function addManualTrip() {
    const miles = Math.max(0, toNumber(manualMiles, 0));
    if (miles <= 0) return;
    const trip = makeManualTrip(miles, settings.payPerMile, manualNote);
    const nextTrips = [trip, ...trips].sort((a, b) => b.endedAt - a.endedAt);
    const saved = saveTrips(nextTrips);
    setTrips(nextTrips);
    setStorageStatus(saved ? "Manual trip saved on this device" : "Storage full or blocked — export a backup now");
    setManualMiles("");
    setManualNote("");
  }

  function deleteTrip(id: string) {
    setTrips((current) => current.filter((trip) => trip.id !== id));
  }

  function clearAllTrips() {
    if (!window.confirm("Clear every saved trip?")) return;
    setTrips([]);
    setActiveTrip(null);
    stopGpsWatch();
    void releaseWakeLock();
  }

  const activeDurationMs = getActiveDuration(activeTrip, now);
  const activeGross = (activeTrip?.miles ?? 0) * settings.payPerMile;

  const totals = useMemo(() => getRoadPaceTotals(trips, new Date(now)), [trips, now]);
  const todayMiles = totals.today.miles + (activeTrip ? activeTrip.miles : 0);
  const todayGross = totals.today.gross + activeGross;
  const weekMiles = totals.week.miles + (activeTrip ? activeTrip.miles : 0);
  const weekGross = totals.week.gross + activeGross;
  const monthMiles = totals.month.miles + (activeTrip ? activeTrip.miles : 0);
  const yearMiles = totals.year.miles + (activeTrip ? activeTrip.miles : 0);
  const dailyProgress = percent(todayMiles, settings.dailyGoalMiles);
  const weeklyProgress = percent(weekMiles, settings.weeklyGoalMiles);
  const remainingToday = Math.max(0, settings.dailyGoalMiles - todayMiles);
  const remainingWeek = Math.max(0, settings.weeklyGoalMiles - weekMiles);
  const weekPace = getWeekPace(settings, weekMiles, new Date(now));
  const monthProjection = getMonthProjection(monthMiles, settings, new Date(now));
  const yearProjection = getYearProjection(yearMiles, settings, new Date(now));
  const bestDay = getBestDay(trips);
  const lastPoint = activeTrip?.points[activeTrip.points.length - 1];

  return (
    <main className="app-shell">
      <header className="hero">
        <div>
          <p className="eyebrow">Garza Unlimited</p>
          <h1>RoadPace</h1>
          <p className="hero-copy">Paid-by-the-mile driver scoreboard. Start the day, track miles, watch the gross build.</p>
        </div>
        <div className="hero-pill">
          <span>{activeTrip ? activeTrip.status : "ready"}</span>
          <strong>{formatMiles(todayMiles)} / {formatMiles(settings.dailyGoalMiles)} mi</strong>
        </div>
      </header>

      <nav className="tabs" aria-label="RoadPace navigation">
        <TabButton active={tab === "dashboard"} onClick={() => setTab("dashboard")}>Dashboard</TabButton>
        <TabButton active={tab === "trips"} onClick={() => setTab("trips")}>Trips</TabButton>
        <TabButton active={tab === "analytics"} onClick={() => setTab("analytics")}>Analytics</TabButton>
        <TabButton active={tab === "settings"} onClick={() => setTab("settings")}>Settings</TabButton>
      </nav>

      {tab === "dashboard" && (
        <section className="stack">
          <section className="scoreboard card glow-card">
            <div className="score-topline">
              <div>
                <p className="eyebrow">Today</p>
                <h2>{formatMiles(todayMiles)} miles</h2>
              </div>
              <div className="mental-pay">
                <span>Mental pay</span>
                <strong>{formatMoney(todayGross)}</strong>
              </div>
            </div>
            <ProgressBar value={dailyProgress} label={`${formatDecimal(dailyProgress, 0)}% of daily goal`} />
            <div className="score-grid">
              <SmallStat label="Remaining" value={`${formatMiles(remainingToday)} mi`} />
              <SmallStat label="Daily target" value={`${formatMiles(settings.dailyGoalMiles)} mi`} />
              <SmallStat label="Rate" value={`${formatMoney(settings.payPerMile)}/mi`} />
            </div>
          </section>

          <section className="controls card">
            <SectionTitle eyebrow="Trip control" title={activeTrip ? "Live trip" : "Start your run"} />
            <div className="button-row">
              <button className="primary-action" onClick={startTrip} disabled={Boolean(activeTrip)}>
                Start
              </button>
              {activeTrip?.status === "running" ? (
                <button className="secondary-action" onClick={pauseTrip}>Pause</button>
              ) : (
                <button className="secondary-action" onClick={resumeTrip} disabled={activeTrip?.status !== "paused"}>Resume</button>
              )}
              <button className="danger-action" onClick={endTrip} disabled={!activeTrip}>End</button>
            </div>

            <div className="live-grid">
              <SmallStat label="Active miles" value={`${formatMiles(activeTrip?.miles ?? 0)} mi`} />
              <SmallStat label="Active gross" value={formatMoney(activeGross)} />
              <SmallStat label="Drive time" value={formatDuration(activeDurationMs)} />
              <SmallStat label="GPS points" value={String(activeTrip?.gpsPointCount ?? activeTrip?.points.length ?? 0)} />
            </div>

            <div className="status-box">
              <div>
                <span className="status-dot" aria-hidden="true" />
                <strong>{gpsStatus}</strong>
              </div>
              <p>
                Wake lock: {wakeLockStatus}. {lastPoint ? `Last accuracy: ${Math.round(lastPoint.accuracy ?? 0)}m.` : "No point captured yet."}
              </p>
              <p>{storageStatus}</p>
              {gpsError && <p className="error-copy">{gpsError}</p>}
            </div>
          </section>

          <section className="card">
            <SectionTitle eyebrow="Week" title="Pace to 3K gross" />
            <div className="week-row">
              <div>
                <h3>{formatMiles(weekMiles)} miles</h3>
                <p>{formatMoney(weekGross)} gross this week</p>
              </div>
              <div className={weekPace.onPace ? "pace-badge good" : "pace-badge warn"}>
                {weekPace.onPace ? "On pace" : `${formatMiles(Math.abs(weekPace.milesBehind))} mi behind`}
              </div>
            </div>
            <ProgressBar value={weeklyProgress} label={`${formatDecimal(weeklyProgress, 0)}% of weekly goal`} />
            <div className="score-grid">
              <SmallStat label="Remaining week" value={`${formatMiles(remainingWeek)} mi`} />
              <SmallStat label="Projected week" value={formatMoney(weekPace.projectedWeekGross)} />
              <SmallStat label="Weekly target" value={formatMoney(settings.weeklyGoalMiles * settings.payPerMile)} />
            </div>
          </section>

          <section className="card manual-card">
            <SectionTitle eyebrow="Backup" title="Manual mileage entry" />
            <p className="muted">Use this if GPS gets blocked, the phone dies, or you just want to punch in odometer miles.</p>
            <div className="manual-form">
              <label>
                Miles
                <input inputMode="decimal" value={manualMiles} onChange={(event) => setManualMiles(event.target.value)} placeholder="582" />
              </label>
              <label>
                Note
                <input value={manualNote} onChange={(event) => setManualNote(event.target.value)} placeholder="Effingham to Dallas" />
              </label>
              <button className="secondary-action" onClick={addManualTrip}>Add</button>
            </div>
          </section>
        </section>
      )}

      {tab === "trips" && (
        <section className="stack">
          <section className="card">
            <div className="split-heading">
              <SectionTitle eyebrow="History" title="Saved trips" />
              <div className="button-row tight">
                <button className="secondary-action small" onClick={() => exportRoadPaceJson(settings, trips, activeTrip)}>Export JSON</button>
                <button className="danger-action small" onClick={clearAllTrips}>Clear</button>
              </div>
            </div>

            {trips.length === 0 ? (
              <div className="empty-state">
                <h3>No trips saved yet.</h3>
                <p>Start a GPS trip or add miles manually and the log will show up here.</p>
              </div>
            ) : (
              <div className="trip-list">
                {trips.map((trip) => (
                  <article className="trip-item" key={trip.id}>
                    <div>
                      <p className="trip-date">{formatShortDate(trip.endedAt)} - {trip.source.toUpperCase()}</p>
                      <h3>{formatMiles(trip.miles)} mi / {formatMoney(trip.gross)}</h3>
                      <p>{formatDateTime(trip.startedAt)} to {formatDateTime(trip.endedAt)} - {formatDuration(trip.durationMs)}</p>
                      {trip.note && <p className="muted">{trip.note}</p>}
                    </div>
                    <button className="text-button" onClick={() => deleteTrip(trip.id)}>Delete</button>
                  </article>
                ))}
              </div>
            )}
          </section>
        </section>
      )}

      {tab === "analytics" && (
        <section className="stack">
          <section className="analytics-grid">
            <MetricCard label="Today" value={`${formatMiles(todayMiles)} mi`} helper={formatMoney(todayGross)} />
            <MetricCard label="Week" value={`${formatMiles(weekMiles)} mi`} helper={formatMoney(weekGross)} />
            <MetricCard label="Month" value={`${formatMiles(monthMiles)} mi`} helper={formatMoney(monthMiles * settings.payPerMile)} />
            <MetricCard label="Year" value={`${formatMiles(yearMiles)} mi`} helper={formatMoney(yearMiles * settings.payPerMile)} />
          </section>

          <section className="card">
            <SectionTitle eyebrow="Projection" title="Where this pace lands" />
            <div className="score-grid">
              <SmallStat label="Projected week" value={formatMoney(weekPace.projectedWeekGross)} />
              <SmallStat label="Projected month" value={formatMoney(monthProjection.projectedGross)} />
              <SmallStat label="Projected year" value={formatMoney(yearProjection.projectedGross)} />
            </div>
          </section>

          <section className="card">
            <SectionTitle eyebrow="Performance" title="Best numbers" />
            <div className="score-grid">
              <SmallStat label="Total trips" value={String(totals.all.trips)} />
              <SmallStat label="All-time miles" value={`${formatMiles(totals.all.miles)} mi`} />
              <SmallStat label="All-time gross" value={formatMoney(totals.all.gross)} />
              <SmallStat label="Best day" value={bestDay ? `${bestDay.dateKey}: ${formatMiles(bestDay.totals.miles)} mi` : "--"} />
            </div>
          </section>
        </section>
      )}

      {tab === "settings" && (
        <section className="stack">
          <section className="card settings-card">
            <SectionTitle eyebrow="RoadPace setup" title="Pay and goals" />
            <div className="settings-grid">
              <label>
                Pay per mile
                <input
                  inputMode="decimal"
                  value={settings.payPerMile}
                  onChange={(event) => setSettings({ ...settings, payPerMile: toNumber(event.target.value, settings.payPerMile) })}
                />
              </label>
              <label>
                Daily goal miles
                <input
                  inputMode="decimal"
                  value={settings.dailyGoalMiles}
                  onChange={(event) => setSettings({ ...settings, dailyGoalMiles: toNumber(event.target.value, settings.dailyGoalMiles) })}
                />
              </label>
              <label>
                Weekly goal miles
                <input
                  inputMode="decimal"
                  value={settings.weeklyGoalMiles}
                  onChange={(event) => setSettings({ ...settings, weeklyGoalMiles: toNumber(event.target.value, settings.weeklyGoalMiles) })}
                />
              </label>
              <label>
                Max GPS accuracy meters
                <input
                  inputMode="decimal"
                  value={settings.maxAccuracyMeters}
                  onChange={(event) => setSettings({ ...settings, maxAccuracyMeters: toNumber(event.target.value, settings.maxAccuracyMeters) })}
                />
              </label>
              <label>
                Max believable speed mph
                <input
                  inputMode="decimal"
                  value={settings.maxSpeedMph}
                  onChange={(event) => setSettings({ ...settings, maxSpeedMph: toNumber(event.target.value, settings.maxSpeedMph) })}
                />
              </label>
              <label>
                Minimum driving speed mph
                <input
                  inputMode="decimal"
                  value={settings.minSpeedMph}
                  onChange={(event) => setSettings({ ...settings, minSpeedMph: toNumber(event.target.value, settings.minSpeedMph) })}
                />
              </label>
            </div>
            <div className="button-row">
              <button className="secondary-action" onClick={() => setSettings(DEFAULT_SETTINGS)}>Reset defaults</button>
              <button className="secondary-action" onClick={() => exportRoadPaceJson(settings, trips, activeTrip)}>Export backup</button>
            </div>
          </section>

          <section className="card note-card">
            <SectionTitle eyebrow="Reality check" title="GPS web app notes" />
            <p>
              RoadPace uses browser GPS while the web app is open. For best tracking, keep the phone mounted, allow location permission, and avoid locking the screen during a live trip. A native iPhone or Android app is the upgrade path for more reliable background GPS.
            </p>
          </section>
        </section>
      )}
    </main>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button className={active ? "tab active" : "tab"} onClick={onClick}>
      {children}
    </button>
  );
}

function SectionTitle({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div className="section-title">
      <p className="eyebrow">{eyebrow}</p>
      <h2>{title}</h2>
    </div>
  );
}

function ProgressBar({ value, label }: { value: number; label: string }) {
  return (
    <div className="progress-wrap" aria-label={label}>
      <div className="progress-meta">
        <span>{label}</span>
        <strong>{formatDecimal(value, 0)}%</strong>
      </div>
      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

function SmallStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="small-stat">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function MetricCard({ label, value, helper }: { label: string; value: string; helper: string }) {
  return (
    <div className="metric-card card">
      <span>{label}</span>
      <strong>{value}</strong>
      <p>{helper}</p>
    </div>
  );
}
