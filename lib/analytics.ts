import type { CompletedTrip, PeriodTotals, RoadPaceSettings } from "./types";

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function startOfWeekMonday(date: Date): Date {
  const base = startOfDay(date);
  const day = base.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  base.setDate(base.getDate() + diff);
  return base;
}

function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function startOfYear(date: Date): Date {
  return new Date(date.getFullYear(), 0, 1);
}

function endOfPeriod(start: Date, days: number): Date {
  const end = new Date(start);
  end.setDate(end.getDate() + days);
  return end;
}

function getTotalsBetween(trips: CompletedTrip[], start: Date, end: Date): PeriodTotals {
  return trips.reduce<PeriodTotals>(
    (totals, trip) => {
      const ended = new Date(trip.endedAt);
      if (ended >= start && ended < end) {
        totals.miles += trip.miles;
        totals.gross += trip.gross;
        totals.trips += 1;
        totals.durationMs += trip.durationMs;
      }
      return totals;
    },
    { miles: 0, gross: 0, trips: 0, durationMs: 0 }
  );
}

export function getRoadPaceTotals(trips: CompletedTrip[], now = new Date()) {
  const todayStart = startOfDay(now);
  const tomorrowStart = endOfPeriod(todayStart, 1);
  const weekStart = startOfWeekMonday(now);
  const weekEnd = endOfPeriod(weekStart, 7);
  const monthStart = startOfMonth(now);
  const nextMonthStart = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const yearStart = startOfYear(now);
  const nextYearStart = new Date(now.getFullYear() + 1, 0, 1);

  return {
    today: getTotalsBetween(trips, todayStart, tomorrowStart),
    week: getTotalsBetween(trips, weekStart, weekEnd),
    month: getTotalsBetween(trips, monthStart, nextMonthStart),
    year: getTotalsBetween(trips, yearStart, nextYearStart),
    all: trips.reduce<PeriodTotals>(
      (totals, trip) => ({
        miles: totals.miles + trip.miles,
        gross: totals.gross + trip.gross,
        trips: totals.trips + 1,
        durationMs: totals.durationMs + trip.durationMs
      }),
      { miles: 0, gross: 0, trips: 0, durationMs: 0 }
    )
  };
}

export function getWeekPace(settings: RoadPaceSettings, weekMiles: number, now = new Date()) {
  const day = now.getDay();
  const mondayBasedDay = day === 0 ? 7 : day;
  const elapsedDays = Math.max(1, mondayBasedDay);
  const expectedMilesByNow = (settings.weeklyGoalMiles / 7) * elapsedDays;
  const projectedWeekMiles = (weekMiles / elapsedDays) * 7;
  const milesBehind = expectedMilesByNow - weekMiles;
  return {
    elapsedDays,
    expectedMilesByNow,
    projectedWeekMiles,
    projectedWeekGross: projectedWeekMiles * settings.payPerMile,
    milesBehind,
    onPace: milesBehind <= 0
  };
}

export function getMonthProjection(monthMiles: number, settings: RoadPaceSettings, now = new Date()) {
  const dayOfMonth = now.getDate();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const projectedMiles = (monthMiles / Math.max(1, dayOfMonth)) * daysInMonth;
  return {
    projectedMiles,
    projectedGross: projectedMiles * settings.payPerMile
  };
}

export function getYearProjection(yearMiles: number, settings: RoadPaceSettings, now = new Date()) {
  const start = new Date(now.getFullYear(), 0, 1).getTime();
  const end = new Date(now.getFullYear() + 1, 0, 1).getTime();
  const elapsed = Math.max(1, now.getTime() - start);
  const projectedMiles = (yearMiles / elapsed) * (end - start);
  return {
    projectedMiles,
    projectedGross: projectedMiles * settings.payPerMile
  };
}

export function getBestDay(trips: CompletedTrip[]) {
  const byDate = new Map<string, PeriodTotals>();
  for (const trip of trips) {
    const d = new Date(trip.endedAt);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const current = byDate.get(key) ?? { miles: 0, gross: 0, trips: 0, durationMs: 0 };
    current.miles += trip.miles;
    current.gross += trip.gross;
    current.trips += 1;
    current.durationMs += trip.durationMs;
    byDate.set(key, current);
  }

  const entries = Array.from(byDate.entries()).sort((a, b) => b[1].miles - a[1].miles);
  if (entries.length === 0) return null;
  return { dateKey: entries[0][0], totals: entries[0][1] };
}
