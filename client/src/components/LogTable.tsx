import { CircleDashed, Pencil, Trash2, AlertTriangle } from "lucide-react";
import type { WorkLog } from "../types";
import { formatDuration, formatHourSlot } from "../utils";

interface LogTableProps {
  logs: WorkLog[];
  admin: boolean;
  emptyText?: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  onEdit?: (log: WorkLog) => void;
  onDelete?: (log: WorkLog) => void;
  editingId?: string | null;
}

export function EmptyState({
  text,
  actionLabel,
  onAction,
}: {
  text: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="empty">
      <CircleDashed size={26} />
      <p>{text}</p>
      {actionLabel && onAction && (
        <button type="button" className="secondary sm" onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function LogTable({
  logs,
  admin,
  emptyText = "No work updates recorded yet.",
  emptyActionLabel,
  onEmptyAction,
  onEdit,
  onDelete,
  editingId,
}: LogTableProps) {
  if (!logs.length) {
    return (
      <EmptyState
        text={emptyText}
        actionLabel={emptyActionLabel}
        onAction={onEmptyAction}
      />
    );
  }

  const showActions = Boolean(onEdit || onDelete);

  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {admin && <th>EMPLOYEE</th>}
            <th>TIME</th>
            <th>PROJECT</th>
            <th>WORK UPDATE</th>
            <th>STATUS</th>
            {showActions && <th className="align-right">ACTIONS</th>}
          </tr>
        </thead>
        <tbody>
          {logs.map((l) => {
            const isEditing = editingId === l._id;
            const timeLabel =
              l.mode === "hourly" && l.hour !== undefined
                ? formatHourSlot(l.hour)
                : `${l.startTime || "--:--"}–${l.endTime || "--:--"}`;
            const duration = l.durationMinutes ?? 60;
            return (
              <tr key={l._id} className={isEditing ? "row-editing" : undefined}>
                {admin && (
                  <td className="nowrap">
                    <b>{l.employee?.name || "Employee"}</b>
                    {l.employee?.department && (
                      <small className="subline">{l.employee.department}</small>
                    )}
                  </td>
                )}
                <td className="nowrap">
                  <span className="time-primary">{timeLabel}</span>
                  <small className="subline">
                    {l.date} · <span className="mode-tag">{formatDuration(duration)}</span>
                  </small>
                </td>
                <td className="nowrap">
                  <span className="project-chip">
                    <span
                      className="color-dot"
                      style={{ background: l.project?.color || "#5368e8" }}
                    />
                    {l.project?.name || "Project"}
                  </span>
                </td>
                <td className="work-cell">
                  <div className="work-desc">{l.description}</div>
                  {l.blocker && (
                    <small className="blocker-note">
                      <AlertTriangle size={12} /> {l.blocker}
                    </small>
                  )}
                </td>
                <td className="nowrap">
                  <span
                    className={`pill ${
                      l.status === "completed"
                        ? "done"
                        : l.status === "blocked"
                        ? "blocked"
                        : "progress"
                    }`}
                  >
                    {l.status === "progress"
                      ? "In progress"
                      : l.status === "completed"
                      ? "Completed"
                      : "Blocked"}
                  </span>
                </td>
                {showActions && (
                  <td className="align-right nowrap">
                    <div className="row-actions">
                      {onEdit && (
                        <button
                          type="button"
                          className="icon-btn sm"
                          title="Edit entry"
                          aria-label="Edit entry"
                          onClick={() => onEdit(l)}
                        >
                          <Pencil size={14} />
                        </button>
                      )}
                      {onDelete && (
                        <button
                          type="button"
                          className="icon-btn sm danger"
                          title="Delete entry"
                          aria-label="Delete entry"
                          onClick={() => onDelete(l)}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
