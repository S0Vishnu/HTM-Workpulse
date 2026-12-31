import type { DashboardData } from "../types";
import { formatDuration, formatHoursDecimal, formatWeekdayShort } from "../utils";

export function WeekTrendChart({
  data,
  activeDate,
  onSelectDate,
}: {
  data: DashboardData["weekTrend"];
  activeDate: string;
  onSelectDate: (date: string) => void;
}) {
  const maxMinutes = Math.max(60, ...data.map((d) => d.minutes));

  return (
    <div className="trend-chart" role="group" aria-label="7-day logged hours trend">
      {data.map((item) => {
        const pct = item.minutes ? Math.max(8, Math.round((item.minutes / maxMinutes) * 100)) : 3;
        const isActive = item.date === activeDate;
        return (
          <button
            type="button"
            key={item.date}
            className={`trend-col ${isActive ? "active" : ""}`}
            onClick={() => onSelectDate(item.date)}
            title={`${item.date}: ${formatDuration(item.minutes)} (${item.entries} ${
              item.entries === 1 ? "entry" : "entries"
            })`}
          >
            <span className="trend-val">{item.minutes ? formatHoursDecimal(item.minutes) : "—"}</span>
            <span className="trend-track">
              <span
                className={`trend-bar ${item.minutes ? "has-data" : ""}`}
                style={{ height: `${pct}%` }}
              />
            </span>
            <span className="trend-day">{formatWeekdayShort(item.date)}</span>
            <span className="trend-date">{item.date.slice(8)}</span>
          </button>
        );
      })}
    </div>
  );
}

export function ProjectBreakdown({
  items,
  totalMinutes,
}: {
  items: DashboardData["byProject"];
  totalMinutes: number;
}) {
  if (!items.length) {
    return <p className="muted tiny breakdown-empty">No project time logged for this date.</p>;
  }
  return (
    <div className="breakdown-list">
      {items.map((item) => {
        const pct = totalMinutes ? Math.round((item.minutes / totalMinutes) * 100) : 0;
        return (
          <div key={item.projectId} className="breakdown-item">
            <div className="breakdown-meta">
              <span className="project-chip">
                <span className="color-dot" style={{ background: item.color }} />
                <b>{item.name}</b>
              </span>
              <span className="breakdown-right">
                {formatDuration(item.minutes)} <small>({pct}%)</small>
              </span>
            </div>
            <div className="progress-track">
              <div
                className="progress-fill"
                style={{ width: `${Math.max(4, pct)}%`, background: item.color }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function DayHourStrip({
  slots,
  onPickHour,
}: {
  slots: DashboardData["hourlySlots"];
  onPickHour?: (hour: number) => void;
}) {
  const hours = Array.from({ length: 12 }, (_, i) => i + 8); // 08:00 - 19:00 focus strip
  const map = new Map(slots.map((s) => [s.hour, s]));

  return (
    <div className="hour-strip">
      {hours.map((h) => {
        const slot = map.get(h);
        const label = `${String(h).padStart(2, "0")}`;
        return (
          <button
            type="button"
            key={h}
            className={`hour-cell ${slot ? "filled" : ""}`}
            title={
              slot
                ? `${label}:00 — ${slot.entries} ${slot.entries === 1 ? "entry" : "entries"} (${formatDuration(
                    slot.minutes
                  )})`
                : `${label}:00 — open slot`
            }
            onClick={() => onPickHour?.(h)}
          >
            <span className="hour-dot" />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}
