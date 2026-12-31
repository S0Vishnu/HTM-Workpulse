import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Activity,
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Download,
  Eye,
  EyeOff,
  FileText,
  FolderKanban,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Timer,
  Users,
  X,
} from "lucide-react";
import { apiRequest, ApiError, downloadCsv } from "./api";
import { DayHourStrip, ProjectBreakdown, WeekTrendChart } from "./components/Charts";
import { EmptyState, LogTable } from "./components/LogTable";
import { ConfirmDialog, Modal } from "./components/Modal";
import type {
  DashboardData,
  Employee,
  LogMode,
  LogStatus,
  PageName,
  Project,
  User,
  WorkLog,
} from "./types";
import {
  calcMinutesBetween,
  formatDuration,
  formatHourSlot,
  formatShortDate,
  getGreeting,
  PROJECT_COLORS,
  shiftISODate,
  todayISO,
} from "./utils";

type ConfirmState = {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void>;
};

export default function App() {
  const [token, setToken] = useState<string>(() => localStorage.getItem("wp-token") || "");
  const [user, setUser] = useState<User | null>(null);
  const [authChecking, setAuthChecking] = useState<boolean>(Boolean(token));
  const [page, setPage] = useState<PageName>("Overview");
  const [mobileOpen, setMobileOpen] = useState(false);

  // Core data
  const [selectedDate, setSelectedDate] = useState<string>(todayISO());
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [logs, setLogs] = useState<WorkLog[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  // Feedback
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);

  // Login form
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showLoginPw, setShowLoginPw] = useState(false);

  // Work log form
  const [editingLogId, setEditingLogId] = useState<string | null>(null);
  const [mode, setMode] = useState<LogMode>("hourly");
  const [projectId, setProjectId] = useState("");
  const [logDate, setLogDate] = useState<string>(todayISO());
  const [hour, setHour] = useState<string>(String(new Date().getHours()));
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("10:00");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<LogStatus>("progress");
  const [blocker, setBlocker] = useState("");

  // Employee modals & filter
  const [empSearch, setEmpSearch] = useState("");
  const [showEmpModal, setShowEmpModal] = useState(false);
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);
  const [empName, setEmpName] = useState("");
  const [empEmail, setEmpEmail] = useState("");
  const [empPassword, setEmpPassword] = useState("");
  const [empDept, setEmpDept] = useState("");

  // Project modals & filter
  const [showArchivedProjects, setShowArchivedProjects] = useState(false);
  const [showProjModal, setShowProjModal] = useState(false);
  const [editingProj, setEditingProj] = useState<Project | null>(null);
  const [projName, setProjName] = useState("");
  const [projDesc, setProjDesc] = useState("");
  const [projColor, setProjColor] = useState(PROJECT_COLORS[0]);

  // Reports filters
  const [repSearch, setRepSearch] = useState("");
  const [repFrom, setRepFrom] = useState(() => shiftISODate(todayISO(), -30));
  const [repTo, setRepTo] = useState(() => todayISO());
  const [repProject, setRepProject] = useState("");
  const [repStatus, setRepStatus] = useState("");
  const [repEmployee, setRepEmployee] = useState("");
  const [repMode, setRepMode] = useState("");
  const [repLogs, setRepLogs] = useState<WorkLog[]>([]);
  const [repLoading, setRepLoading] = useState(false);

  // Account password modal
  const [showPwModal, setShowPwModal] = useState(false);
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");

  // Auto-dismiss success notice
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 3500);
    return () => clearTimeout(t);
  }, [notice]);

  const handleAuthError = useCallback((err: unknown) => {
    if (err instanceof ApiError && err.status === 401) {
      localStorage.removeItem("wp-token");
      setToken("");
      setUser(null);
      return true;
    }
    return false;
  }, []);

  const refreshCore = useCallback(
    async (activeToken = token, dashDate = selectedDate) => {
      if (!activeToken) {
        setAuthChecking(false);
        return;
      }
      setLoadingData(true);
      try {
        const me = await apiRequest<User>("/me", activeToken);
        setUser(me);
        const includeArch = me.role === "admin" ? "?includeArchived=true" : "";
        const [pr, dash, recent] = await Promise.all([
          apiRequest<Project[]>(`/projects${includeArch}`, activeToken),
          apiRequest<DashboardData>(`/dashboard?date=${dashDate}`, activeToken),
          apiRequest<WorkLog[]>(`/logs?limit=40`, activeToken),
        ]);
        setProjects(pr);
        setDashboard(dash);
        setLogs(recent);
        const firstActive = pr.find((p) => p.status === "active");
        setProjectId((prev) =>
          prev && pr.some((p) => p._id === prev && p.status === "active")
            ? prev
            : firstActive?._id || ""
        );
        if (me.role === "admin") {
          const emps = await apiRequest<Employee[]>(`/employees?date=${dashDate}`, activeToken);
          setEmployees(emps);
        }
      } catch (err) {
        if (!handleAuthError(err)) {
          setError(err instanceof Error ? err.message : "Failed to load workspace");
        }
      } finally {
        setAuthChecking(false);
        setLoadingData(false);
      }
    },
    [token, selectedDate, handleAuthError]
  );

  useEffect(() => {
    refreshCore(token, selectedDate);
  }, [token, selectedDate, refreshCore]);

  const buildReportParams = useCallback(() => {
    const params = new URLSearchParams();
    if (repFrom) params.set("from", repFrom);
    if (repTo) params.set("to", repTo);
    if (repProject) params.set("project", repProject);
    if (repStatus) params.set("status", repStatus);
    if (repMode) params.set("mode", repMode);
    if (user?.role === "admin" && repEmployee) params.set("employee", repEmployee);
    if (repSearch.trim()) params.set("q", repSearch.trim());
    return params;
  }, [repFrom, repTo, repProject, repStatus, repMode, repEmployee, repSearch, user?.role]);

  const loadReports = useCallback(async () => {
    if (!token || !user) return;
    setRepLoading(true);
    try {
      const qs = buildReportParams().toString();
      const data = await apiRequest<WorkLog[]>(`/logs${qs ? `?${qs}` : ""}`, token);
      setRepLogs(data);
    } catch (err) {
      if (!handleAuthError(err)) {
        setError(err instanceof Error ? err.message : "Failed to load reports");
      }
    } finally {
      setRepLoading(false);
    }
  }, [token, user, buildReportParams, handleAuthError]);

  useEffect(() => {
    if (page === "Reports" && user) {
      const t = setTimeout(loadReports, 180);
      return () => clearTimeout(t);
    }
  }, [page, user, loadReports]);

  // ---------- Auth Actions ----------
  const signIn = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const data = await apiRequest<{ token: string; user: User }>("/auth/login", "", {
        method: "POST",
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      localStorage.setItem("wp-token", data.token);
      setToken(data.token);
      setUser(data.user);
      setLoginPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed");
    } finally {
      setBusy(false);
    }
  };

  const signOut = () => {
    localStorage.removeItem("wp-token");
    setToken("");
    setUser(null);
    setPage("Overview");
    setEditingLogId(null);
    setLogs([]);
    setDashboard(null);
    setProjects([]);
    setEmployees([]);
    setError("");
    setNotice("");
  };

  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (newPw !== confirmPw) {
      setError("New passwords do not match");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await apiRequest("/me/password", token, {
        method: "PATCH",
        body: JSON.stringify({ currentPassword: currentPw, newPassword: newPw }),
      });
      setShowPwModal(false);
      setCurrentPw("");
      setNewPw("");
      setConfirmPw("");
      setNotice("Password updated successfully");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update password");
    } finally {
      setBusy(false);
    }
  };

  // ---------- Work Log Actions ----------
  const resetLogForm = () => {
    setEditingLogId(null);
    setDescription("");
    setBlocker("");
    setStatus("progress");
  };

  const startEditLog = (log: WorkLog) => {
    setEditingLogId(log._id);
    setMode(log.mode);
    setProjectId(log.project?._id || projectId);
    setLogDate(log.date);
    if (log.mode === "hourly" && log.hour !== undefined) setHour(String(log.hour));
    if (log.mode === "flexible") {
      setStartTime(log.startTime || "09:00");
      setEndTime(log.endTime || "10:00");
    }
    setDescription(log.description);
    setStatus(log.status);
    setBlocker(log.blocker || "");
    setPage("Work logs");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handlePickHourFromStrip = (pickedHour: number) => {
    const existing = dashboard?.logs.find(
      (l) => l.mode === "hourly" && l.hour === pickedHour && (!user || l.employee?._id === user.id || user.role === "employee")
    );
    if (existing) {
      startEditLog(existing);
    } else {
      resetLogForm();
      setMode("hourly");
      setLogDate(selectedDate);
      setHour(String(pickedHour));
      setPage("Work logs");
    }
  };

  const flexibleMinutes = calcMinutesBetween(startTime, endTime);

  const saveLog = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (mode === "flexible" && flexibleMinutes <= 0) {
      setError("End time must be after start time");
      return;
    }
    setBusy(true);
    try {
      const payload = {
        project: projectId,
        mode,
        date: logDate,
        hour: mode === "hourly" ? Number(hour) : undefined,
        startTime: mode === "flexible" ? startTime : undefined,
        endTime: mode === "flexible" ? endTime : undefined,
        description,
        status,
        blocker,
      };
      if (editingLogId) {
        await apiRequest(`/logs/${editingLogId}`, token, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        setNotice("Work entry updated");
      } else {
        await apiRequest("/logs", token, {
          method: "POST",
          body: JSON.stringify(payload),
        });
        setNotice(mode === "hourly" ? "Hourly update saved" : "Work update saved");
      }
      resetLogForm();
      await refreshCore(token, selectedDate);
      if (page === "Reports") await loadReports();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save work update");
    } finally {
      setBusy(false);
    }
  };

  const requestDeleteLog = (log: WorkLog) => {
    setConfirmState({
      title: "Delete work entry?",
      message: `This will permanently remove "${log.description.slice(0, 60)}${
        log.description.length > 60 ? "…" : ""
      }" logged for ${log.date}.`,
      confirmLabel: "Delete entry",
      danger: true,
      onConfirm: async () => {
        await apiRequest(`/logs/${log._id}`, token, { method: "DELETE" });
        if (editingLogId === log._id) resetLogForm();
        setNotice("Work entry deleted");
        await refreshCore(token, selectedDate);
        if (page === "Reports") await loadReports();
      },
    });
  };

  // ---------- Employee Actions ----------
  const openCreateEmployee = () => {
    setEditingEmp(null);
    setEmpName("");
    setEmpEmail("");
    setEmpPassword("");
    setEmpDept("");
    setShowEmpModal(true);
  };

  const openEditEmployee = (emp: Employee) => {
    setEditingEmp(emp);
    setEmpName(emp.name);
    setEmpEmail(emp.email);
    setEmpPassword("");
    setEmpDept(emp.department || "");
    setShowEmpModal(true);
  };

  const saveEmployee = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (editingEmp) {
        const body: Record<string, string> = { name: empName, department: empDept };
        if (empPassword.trim()) body.password = empPassword.trim();
        await apiRequest(`/employees/${editingEmp._id}`, token, {
          method: "PATCH",
          body: JSON.stringify(body),
        });
        setNotice("Employee profile updated");
      } else {
        await apiRequest("/employees", token, {
          method: "POST",
          body: JSON.stringify({
            name: empName,
            email: empEmail,
            password: empPassword,
            department: empDept,
          }),
        });
        setNotice("Employee profile created");
      }
      setShowEmpModal(false);
      await refreshCore(token, selectedDate);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save employee");
    } finally {
      setBusy(false);
    }
  };

  const toggleEmployee = (emp: Employee) => {
    const nextActive = !emp.active;
    setConfirmState({
      title: nextActive ? "Reactivate employee?" : "Deactivate employee?",
      message: nextActive
        ? `${emp.name} will be able to sign in again and log work.`
        : `${emp.name} will immediately lose access until reactivated. Historical logs remain intact.`,
      confirmLabel: nextActive ? "Activate" : "Deactivate",
      danger: !nextActive,
      onConfirm: async () => {
        await apiRequest(`/employees/${emp._id}`, token, {
          method: "PATCH",
          body: JSON.stringify({ active: nextActive }),
        });
        setNotice(nextActive ? `${emp.name} reactivated` : `${emp.name} deactivated`);
        await refreshCore(token, selectedDate);
      },
    });
  };

  // ---------- Project Actions ----------
  const openCreateProject = () => {
    setEditingProj(null);
    setProjName("");
    setProjDesc("");
    setProjColor(PROJECT_COLORS[projects.length % PROJECT_COLORS.length]);
    setShowProjModal(true);
  };

  const openEditProject = (proj: Project) => {
    setEditingProj(proj);
    setProjName(proj.name);
    setProjDesc(proj.description || "");
    setProjColor(proj.color || PROJECT_COLORS[0]);
    setShowProjModal(true);
  };

  const saveProject = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (editingProj) {
        await apiRequest(`/projects/${editingProj._id}`, token, {
          method: "PATCH",
          body: JSON.stringify({ name: projName, description: projDesc, color: projColor }),
        });
        setNotice("Project updated");
      } else {
        await apiRequest("/projects", token, {
          method: "POST",
          body: JSON.stringify({ name: projName, description: projDesc, color: projColor }),
        });
        setNotice("Project created");
      }
      setShowProjModal(false);
      await refreshCore(token, selectedDate);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save project");
    } finally {
      setBusy(false);
    }
  };

  const toggleProjectStatus = async (proj: Project) => {
    const nextStatus = proj.status === "active" ? "archived" : "active";
    try {
      await apiRequest(`/projects/${proj._id}`, token, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      setNotice(nextStatus === "archived" ? `${proj.name} archived` : `${proj.name} restored`);
      await refreshCore(token, selectedDate);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update project status");
    }
  };

  // ---------- Reports Export ----------
  const handleExportCsv = async () => {
    setError("");
    try {
      const qs = buildReportParams().toString();
      await downloadCsv(
        `/logs/export${qs ? `?${qs}` : ""}`,
        token,
        `workpulse-report-${repFrom || "all"}-to-${repTo || todayISO()}.csv`
      );
      setNotice("CSV report downloaded");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed");
    }
  };

  // ---------- Derived ----------
  const activeProjects = useMemo(() => projects.filter((p) => p.status === "active"), [projects]);
  const visibleProjects = useMemo(
    () => (showArchivedProjects ? projects : activeProjects),
    [showArchivedProjects, projects, activeProjects]
  );

  const loggedHoursForDate = useMemo(() => {
    const set = new Set<number>();
    logs.forEach((l) => {
      if (l.mode === "hourly" && l.date === logDate && l.hour !== undefined) {
        if (!user || user.role === "employee" || l.employee?._id === user.id) {
          set.add(l.hour);
        }
      }
    });
    return set;
  }, [logs, logDate, user]);

  const filteredEmployees = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter((e) =>
      `${e.name} ${e.email} ${e.department || ""}`.toLowerCase().includes(q)
    );
  }, [employees, empSearch]);

  const reportSummary = useMemo(() => {
    let minutes = 0;
    let completed = 0;
    let blocked = 0;
    for (const l of repLogs) {
      minutes += l.durationMinutes ?? 60;
      if (l.status === "completed") completed++;
      if (l.status === "blocked") blocked++;
    }
    return { entries: repLogs.length, minutes, completed, blocked };
  }, [repLogs]);

  // ---------- Auth Splash ----------
  if (authChecking) {
    return (
      <div className="splash-screen">
        <div className="brand-icon lg">
          <Activity size={24} />
        </div>
        <p>Loading WorkPulse…</p>
      </div>
    );
  }

  // ---------- Login View ----------
  if (!token || !user) {
    return (
      <main className="login-wrap">
        <section className="login-art">
          <div className="brand">
            <span className="brand-icon">
              <Activity size={20} />
            </span>
            workpulse
          </div>
          <div className="login-copy">
            <span className="eyebrow">INTERNAL WORKSPACE</span>
            <h1>
              Make every
              <br />
              hour <em>count.</em>
            </h1>
            <p>
              Track hourly progress, flexible focus sessions, and team blockers in one calm
              workspace.
            </p>
            <div className="art-features">
              <span>
                <CheckCircle2 size={14} /> Hourly &amp; flexible logs
              </span>
              <span>
                <CheckCircle2 size={14} /> Project time breakdown
              </span>
              <span>
                <CheckCircle2 size={14} /> Instant CSV reports
              </span>
            </div>
          </div>
          <div className="art-foot">WORK SMARTER · STAY IN SYNC</div>
        </section>

        <form className="login-panel" onSubmit={signIn}>
          <div className="mobile-brand">
            <span className="brand-icon sm">
              <Activity size={17} />
            </span>
            WorkPulse
          </div>
          <div>
            <span className="eyebrow">WELCOME BACK</span>
            <h2>Sign in to your workspace</h2>
            <p className="muted">Use the email and password provided by your administrator.</p>
          </div>

          <label>
            Work email
            <input
              type="email"
              required
              autoComplete="email"
              placeholder="you@company.com"
              value={loginEmail}
              onChange={(e) => setLoginEmail(e.target.value)}
            />
          </label>

          <label>
            Password
            <div className="input-with-action">
              <input
                type={showLoginPw ? "text" : "password"}
                required
                autoComplete="current-password"
                placeholder="Enter your password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
              />
              <button
                type="button"
                className="input-action-btn"
                onClick={() => setShowLoginPw((s) => !s)}
                aria-label={showLoginPw ? "Hide password" : "Show password"}
              >
                {showLoginPw ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </label>

          {error && (
            <div className="alert" role="alert">
              <span>{error}</span>
              <button type="button" onClick={() => setError("")} aria-label="Dismiss error">
                <X size={15} />
              </button>
            </div>
          )}

          <button className="primary full" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"} <ArrowUpRight size={17} />
          </button>

          <div className="secure-note">
            <ShieldCheck size={15} /> Secure, invite-only access
          </div>
        </form>
      </main>
    );
  }

  const isAdmin = user.role === "admin";
  const nav: Array<{ name: PageName; icon: typeof LayoutDashboard }> = [
    { name: "Overview", icon: LayoutDashboard },
    { name: "Work logs", icon: Clock3 },
    ...(isAdmin
      ? [
          { name: "Employees" as const, icon: Users },
          { name: "Projects" as const, icon: FolderKanban },
        ]
      : []),
    { name: "Reports", icon: FileText },
  ];

  const isToday = selectedDate === todayISO();

  const headingCopy: Record<PageName, { title: string; desc: string }> = {
    Overview: {
      title: `${getGreeting()}, ${user.name.split(" ")[0]}`,
      desc: isToday
        ? "Here’s the live pulse of work logged today."
        : `Reviewing recorded work for ${formatShortDate(selectedDate)}.`,
    },
    "Work logs": {
      title: editingLogId ? "Edit work entry" : "Work logs",
      desc: "Capture hourly updates or flexible focus sessions and manage your entries.",
    },
    Employees: {
      title: "Employees",
      desc: "Create accounts, update departments, reset passwords, and control access.",
    },
    Projects: {
      title: "Projects",
      desc: "Organize team workstreams, color codes, and archive completed initiatives.",
    },
    Reports: {
      title: "Reports",
      desc: "Filter historical activity, review hours, and export clean CSV snapshots.",
    },
  };

  return (
    <div className="app-shell">
      {mobileOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside className={`sidebar ${mobileOpen ? "open" : ""}`}>
        <div className="brand">
          <span className="brand-icon">
            <Activity size={19} />
          </span>
          workpulse
        </div>
        <div className="workspace-label">WORKSPACE</div>
        <nav aria-label="Primary">
          {nav.map((n) => (
            <button
              key={n.name}
              type="button"
              className={page === n.name ? "nav-item active" : "nav-item"}
              onClick={() => {
                setPage(n.name);
                setMobileOpen(false);
                setError("");
              }}
            >
              <n.icon size={18} />
              <span>{n.name}</span>
            </button>
          ))}
        </nav>

        <div className="side-bottom">
          <div className="side-status">
            <span className="live-dot" />
            <span>Workspace online</span>
          </div>
          <button
            type="button"
            className="side-link"
            onClick={() => {
              setCurrentPw("");
              setNewPw("");
              setConfirmPw("");
              setShowPwModal(true);
            }}
          >
            <KeyRound size={15} /> Change password
          </button>
          <div className="profile">
            <div className="avatar">{user.name.slice(0, 1).toUpperCase()}</div>
            <div className="profile-meta">
              <b>{user.name}</b>
              <small>{isAdmin ? "Administrator" : user.department || "Employee"}</small>
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={signOut}
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn mobile-menu"
              onClick={() => setMobileOpen((o) => !o)}
              aria-label="Toggle navigation"
            >
              <Menu size={20} />
            </button>
            <div className="crumb">
              Workspace <span>/</span> <b>{page}</b>
            </div>
          </div>
          <div className="top-right">
            <button
              type="button"
              className="secondary sm quick-log-btn"
              onClick={() => {
                resetLogForm();
                setLogDate(selectedDate);
                setPage("Work logs");
              }}
            >
              <Plus size={14} /> Log work
            </button>
            <span className="date-chip">
              <CalendarDays size={14} />
              {formatShortDate(todayISO())}
            </span>
            <div className="avatar small" title={user.email}>
              {user.name.slice(0, 1).toUpperCase()}
            </div>
          </div>
        </header>

        <div className="content">
          <div className="page-heading">
            <div>
              <span className="eyebrow">{isAdmin ? "ADMIN CONSOLE" : "MY WORKSPACE"}</span>
              <h1>{headingCopy[page].title}</h1>
              <p>{headingCopy[page].desc}</p>
            </div>

            {page === "Overview" && (
              <div className="date-switcher">
                <button
                  type="button"
                  className="icon-btn sm"
                  onClick={() => setSelectedDate(shiftISODate(selectedDate, -1))}
                  title="Previous day"
                  aria-label="Previous day"
                >
                  <ChevronLeft size={16} />
                </button>
                <input
                  type="date"
                  value={selectedDate}
                  max={todayISO()}
                  onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                  aria-label="Dashboard date"
                />
                <button
                  type="button"
                  className="icon-btn sm"
                  disabled={isToday}
                  onClick={() => setSelectedDate(shiftISODate(selectedDate, 1))}
                  title="Next day"
                  aria-label="Next day"
                >
                  <ChevronRight size={16} />
                </button>
                {!isToday && (
                  <button
                    type="button"
                    className="text-btn"
                    onClick={() => setSelectedDate(todayISO())}
                  >
                    Today
                  </button>
                )}
              </div>
            )}

            {isAdmin && page === "Employees" && (
              <button type="button" className="primary" onClick={openCreateEmployee}>
                <Plus size={16} /> Add employee
              </button>
            )}
            {isAdmin && page === "Projects" && (
              <button type="button" className="primary" onClick={openCreateProject}>
                <Plus size={16} /> New project
              </button>
            )}
            {page === "Reports" && (
              <button type="button" className="secondary" onClick={handleExportCsv}>
                <Download size={15} /> Export CSV
              </button>
            )}
          </div>

          {error && (
            <div className="alert inline-alert" role="alert">
              <span>{error}</span>
              <button type="button" onClick={() => setError("")} aria-label="Dismiss error">
                <X size={15} />
              </button>
            </div>
          )}

          {notice && (
            <div className="notice" role="status">
              <span>{notice}</span>
              <button type="button" onClick={() => setNotice("")} aria-label="Dismiss notice">
                <X size={15} />
              </button>
            </div>
          )}

          {/* ---------- OVERVIEW ---------- */}
          {page === "Overview" && (
            <>
              <div className={`stats ${loadingData && !dashboard ? "loading" : ""}`}>
                <div className="stat-card">
                  <div className="stat-top">
                    <span>Time logged</span>
                    <span className="stat-icon violet">
                      <Timer size={17} />
                    </span>
                  </div>
                  <strong>{formatDuration(dashboard?.totalMinutes || 0)}</strong>
                  <small>
                    {dashboard?.entries || 0}{" "}
                    {(dashboard?.entries || 0) === 1 ? "entry" : "entries"} on{" "}
                    {isToday ? "today" : selectedDate}
                  </small>
                </div>

                <div className="stat-card">
                  <div className="stat-top">
                    <span>{isAdmin ? "Active team" : "Hourly slots"}</span>
                    <span className="stat-icon blue">
                      {isAdmin ? <Users size={17} /> : <Clock3 size={17} />}
                    </span>
                  </div>
                  <strong>
                    {isAdmin ? dashboard?.employees ?? 0 : dashboard?.hourlyEntries ?? 0}
                  </strong>
                  <small>
                    {isAdmin
                      ? `${dashboard?.hourlyEntries || 0} hourly · ${
                          dashboard?.flexibleEntries || 0
                        } flexible`
                      : `${dashboard?.flexibleEntries || 0} flexible entries`}
                  </small>
                </div>

                <div className="stat-card">
                  <div className="stat-top">
                    <span>Completed</span>
                    <span className="stat-icon green">
                      <CheckCircle2 size={17} />
                    </span>
                  </div>
                  <strong>{dashboard?.completed ?? 0}</strong>
                  <small>{dashboard?.inProgress ?? 0} in progress</small>
                </div>

                <div className="stat-card">
                  <div className="stat-top">
                    <span>Needs attention</span>
                    <span className="stat-icon orange">
                      <AlertTriangle size={17} />
                    </span>
                  </div>
                  <strong>{dashboard?.blocked ?? 0}</strong>
                  <small>Blocked updates</small>
                </div>
              </div>

              <div className="overview-grid">
                <section className="panel">
                  <div className="section-head">
                    <div>
                      <h3>7-day trend</h3>
                      <p>Click any day to inspect its snapshot.</p>
                    </div>
                  </div>
                  <WeekTrendChart
                    data={dashboard?.weekTrend || []}
                    activeDate={selectedDate}
                    onSelectDate={setSelectedDate}
                  />
                </section>

                <section className="panel">
                  <div className="section-head">
                    <div>
                      <h3>Project breakdown</h3>
                      <p>Distribution for {isToday ? "today" : selectedDate}.</p>
                    </div>
                    <span className="muted tiny">
                      {formatDuration(dashboard?.totalMinutes || 0)} total
                    </span>
                  </div>
                  <ProjectBreakdown
                    items={dashboard?.byProject || []}
                    totalMinutes={dashboard?.totalMinutes || 0}
                  />
                </section>
              </div>

              <section className="panel">
                <div className="section-head">
                  <div>
                    <h3>Daily hourly coverage (08:00–19:00)</h3>
                    <p>Filled hours are highlighted. Click any hour to log or edit.</p>
                  </div>
                </div>
                <DayHourStrip
                  slots={dashboard?.hourlySlots || []}
                  onPickHour={handlePickHourFromStrip}
                />
              </section>

              <section className="panel">
                <div className="section-head">
                  <div>
                    <h3>{isToday ? "Today’s activity" : `Activity on ${selectedDate}`}</h3>
                    <p>Work updates from {isAdmin ? "your team" : "your account"}.</p>
                  </div>
                  <button type="button" className="text-btn" onClick={() => setPage("Work logs")}>
                    Log or view all <ArrowUpRight size={15} />
                  </button>
                </div>
                <LogTable
                  logs={dashboard?.logs || []}
                  admin={isAdmin}
                  emptyText={`No work updates recorded for ${
                    isToday ? "today" : selectedDate
                  }.`}
                  emptyActionLabel="Log your first update"
                  onEmptyAction={() => {
                    resetLogForm();
                    setLogDate(selectedDate);
                    setPage("Work logs");
                  }}
                  onEdit={startEditLog}
                  onDelete={requestDeleteLog}
                  editingId={editingLogId}
                />
              </section>
            </>
          )}

          {/* ---------- WORK LOGS ---------- */}
          {page === "Work logs" && (
            <div className="two-col">
              <section className="panel form-panel">
                <div className="section-head">
                  <div>
                    <h3>{editingLogId ? "Editing entry" : "Log your work"}</h3>
                    <p>
                      {editingLogId
                        ? "Update details and save your changes."
                        : "Capture what moved forward."}
                    </p>
                  </div>
                  {editingLogId ? (
                    <button type="button" className="text-btn" onClick={resetLogForm}>
                      Cancel edit
                    </button>
                  ) : (
                    <span className="stat-icon violet">
                      <Clock3 size={17} />
                    </span>
                  )}
                </div>

                <form onSubmit={saveLog}>
                  <div className="segmented" role="tablist">
                    <button
                      type="button"
                      className={mode === "hourly" ? "selected" : ""}
                      onClick={() => setMode("hourly")}
                    >
                      Hourly slot
                    </button>
                    <button
                      type="button"
                      className={mode === "flexible" ? "selected" : ""}
                      onClick={() => setMode("flexible")}
                    >
                      Flexible time
                    </button>
                  </div>

                  <label>
                    Project
                    <select
                      required
                      value={projectId}
                      onChange={(e) => setProjectId(e.target.value)}
                    >
                      <option value="">Select project</option>
                      {activeProjects.map((p) => (
                        <option value={p._id} key={p._id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    {!activeProjects.length && (
                      <small className="hint warn">
                        No active projects available. Ask an admin to create one.
                      </small>
                    )}
                  </label>

                  <label>
                    Date
                    <input
                      type="date"
                      value={logDate}
                      onChange={(e) => setLogDate(e.target.value)}
                      required
                    />
                  </label>

                  {mode === "hourly" ? (
                    <label>
                      Hour slot
                      <select value={hour} onChange={(e) => setHour(e.target.value)}>
                        {Array.from({ length: 24 }, (_, i) => (
                          <option value={i} key={i}>
                            {formatHourSlot(i)}
                            {loggedHoursForDate.has(i) ? " (logged — updates slot)" : ""}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <>
                      <div className="field-row">
                        <label>
                          Start time
                          <input
                            type="time"
                            value={startTime}
                            onChange={(e) => setStartTime(e.target.value)}
                            required
                          />
                        </label>
                        <label>
                          End time
                          <input
                            type="time"
                            value={endTime}
                            onChange={(e) => setEndTime(e.target.value)}
                            required
                          />
                        </label>
                      </div>
                      <div
                        className={`duration-preview ${
                          flexibleMinutes <= 0 ? "invalid" : ""
                        }`}
                      >
                        {flexibleMinutes > 0
                          ? `Duration: ${formatDuration(flexibleMinutes)}`
                          : "End time must be after start time"}
                      </div>
                    </>
                  )}

                  <label>
                    Work description
                    <textarea
                      required
                      rows={4}
                      placeholder="What did you work on? Include progress, decisions or deliverables…"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                    />
                  </label>

                  <label>
                    Status
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as LogStatus)}
                    >
                      <option value="progress">In progress</option>
                      <option value="completed">Completed</option>
                      <option value="blocked">Blocked</option>
                    </select>
                  </label>

                  <label>
                    <span>
                      Blockers or remarks <span className="optional">OPTIONAL</span>
                    </span>
                    <textarea
                      rows={2}
                      placeholder="Any dependency, risk, or handoff note?"
                      value={blocker}
                      onChange={(e) => setBlocker(e.target.value)}
                    />
                  </label>

                  <button
                    className="primary full"
                    disabled={
                      busy ||
                      !activeProjects.length ||
                      (mode === "flexible" && flexibleMinutes <= 0)
                    }
                  >
                    {busy
                      ? "Saving…"
                      : editingLogId
                      ? "Update entry"
                      : "Save work update"}
                    <ArrowUpRight size={16} />
                  </button>
                </form>
              </section>

              <section className="panel">
                <div className="section-head">
                  <div>
                    <h3>Recent entries</h3>
                    <p>Click edit to modify or remove any recorded item.</p>
                  </div>
                </div>
                <LogTable
                  logs={logs}
                  admin={isAdmin}
                  onEdit={startEditLog}
                  onDelete={requestDeleteLog}
                  editingId={editingLogId}
                />
              </section>
            </div>
          )}

          {/* ---------- EMPLOYEES ---------- */}
          {page === "Employees" && isAdmin && (
            <section className="panel">
              <div className="section-head">
                <div>
                  <h3>Team members</h3>
                  <p>
                    {employees.filter((e) => e.active).length} active · {employees.length} total
                  </p>
                </div>
                <div className="search">
                  <Search size={15} />
                  <input
                    placeholder="Search name, email or dept"
                    value={empSearch}
                    onChange={(e) => setEmpSearch(e.target.value)}
                  />
                </div>
              </div>

              {!filteredEmployees.length ? (
                <EmptyState
                  text={
                    employees.length
                      ? "No employees match your search."
                      : "No employee accounts yet. Add your first team member."
                  }
                  actionLabel={!employees.length ? "Add employee" : undefined}
                  onAction={!employees.length ? openCreateEmployee : undefined}
                />
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>EMPLOYEE</th>
                        <th>DEPARTMENT</th>
                        <th>TODAY</th>
                        <th>TOTAL</th>
                        <th>LAST ACTIVE</th>
                        <th>ACCESS</th>
                        <th className="align-right">ACTIONS</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredEmployees.map((emp) => (
                        <tr key={emp._id}>
                          <td className="nowrap">
                            <b>{emp.name}</b>
                            <small className="subline">{emp.email}</small>
                          </td>
                          <td>{emp.department || "—"}</td>
                          <td className="nowrap">{formatDuration(emp.todayMinutes)}</td>
                          <td className="nowrap">
                            {formatDuration(emp.totalMinutes)}
                            <small className="subline">{emp.entryCount} entries</small>
                          </td>
                          <td className="nowrap">{emp.lastLogDate || "—"}</td>
                          <td className="nowrap">
                            <span className={`pill ${emp.active ? "done" : "blocked"}`}>
                              {emp.active ? "Active" : "Inactive"}
                            </span>
                          </td>
                          <td className="align-right nowrap">
                            <div className="row-actions">
                              <button
                                type="button"
                                className="icon-btn sm"
                                title="Edit employee"
                                aria-label="Edit employee"
                                onClick={() => openEditEmployee(emp)}
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                type="button"
                                className="text-btn"
                                onClick={() => toggleEmployee(emp)}
                              >
                                {emp.active ? "Deactivate" : "Activate"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* ---------- PROJECTS ---------- */}
          {page === "Projects" && isAdmin && (
            <>
              <div className="toolbar-row">
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={showArchivedProjects}
                    onChange={(e) => setShowArchivedProjects(e.target.checked)}
                  />
                  Show archived projects
                </label>
                <span className="muted tiny">
                  {activeProjects.length} active · {projects.length - activeProjects.length}{" "}
                  archived
                </span>
              </div>

              {!visibleProjects.length ? (
                <section className="panel">
                  <EmptyState
                    text="No projects to display. Create your first project."
                    actionLabel="New project"
                    onAction={openCreateProject}
                  />
                </section>
              ) : (
                <div className="project-grid">
                  {visibleProjects.map((p) => (
                    <div
                      className={`project-card ${p.status === "archived" ? "archived" : ""}`}
                      key={p._id}
                    >
                      <div className="project-card-top">
                        <span
                          className="project-badge-icon"
                          style={{
                            background: `${p.color || "#5368e8"}1a`,
                            color: p.color || "#5368e8",
                          }}
                        >
                          <FolderKanban size={18} />
                        </span>
                        <div className="row-actions">
                          <button
                            type="button"
                            className="icon-btn sm"
                            title="Edit project"
                            aria-label="Edit project"
                            onClick={() => openEditProject(p)}
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn sm"
                            title={p.status === "active" ? "Archive project" : "Restore project"}
                            aria-label={
                              p.status === "active" ? "Archive project" : "Restore project"
                            }
                            onClick={() => toggleProjectStatus(p)}
                          >
                            {p.status === "active" ? (
                              <Archive size={14} />
                            ) : (
                              <ArchiveRestore size={14} />
                            )}
                          </button>
                        </div>
                      </div>
                      <h3>{p.name}</h3>
                      <p>{p.description || "No description added."}</p>
                      <div className="project-card-foot">
                        <span
                          className={`pill ${p.status === "active" ? "done" : "muted-pill"}`}
                        >
                          {p.status}
                        </span>
                        <span className="muted tiny">
                          {p.entryCount} entries · {formatDuration(p.totalMinutes)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {/* ---------- REPORTS ---------- */}
          {page === "Reports" && (
            <>
              <section className="panel filter-panel">
                <div className="filter-grid">
                  <label>
                    From
                    <input
                      type="date"
                      value={repFrom}
                      onChange={(e) => setRepFrom(e.target.value)}
                    />
                  </label>
                  <label>
                    To
                    <input
                      type="date"
                      value={repTo}
                      onChange={(e) => setRepTo(e.target.value)}
                    />
                  </label>
                  <label>
                    Project
                    <select value={repProject} onChange={(e) => setRepProject(e.target.value)}>
                      <option value="">All projects</option>
                      {projects.map((p) => (
                        <option key={p._id} value={p._id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Status
                    <select value={repStatus} onChange={(e) => setRepStatus(e.target.value)}>
                      <option value="">All statuses</option>
                      <option value="completed">Completed</option>
                      <option value="progress">In progress</option>
                      <option value="blocked">Blocked</option>
                    </select>
                  </label>
                  <label>
                    Mode
                    <select value={repMode} onChange={(e) => setRepMode(e.target.value)}>
                      <option value="">All modes</option>
                      <option value="hourly">Hourly</option>
                      <option value="flexible">Flexible</option>
                    </select>
                  </label>
                  {isAdmin && (
                    <label>
                      Employee
                      <select
                        value={repEmployee}
                        onChange={(e) => setRepEmployee(e.target.value)}
                      >
                        <option value="">All employees</option>
                        {employees.map((e) => (
                          <option key={e._id} value={e._id}>
                            {e.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>

                <div className="filter-bottom">
                  <div className="search wide">
                    <Search size={15} />
                    <input
                      placeholder="Search description or blockers…"
                      value={repSearch}
                      onChange={(e) => setRepSearch(e.target.value)}
                    />
                  </div>
                  <button
                    type="button"
                    className="text-btn"
                    onClick={() => {
                      setRepFrom(shiftISODate(todayISO(), -30));
                      setRepTo(todayISO());
                      setRepProject("");
                      setRepStatus("");
                      setRepMode("");
                      setRepEmployee("");
                      setRepSearch("");
                    }}
                  >
                    Reset filters
                  </button>
                </div>
              </section>

              <div className="stats">
                <div className="stat-card">
                  <div className="stat-top">
                    <span>Matching entries</span>
                    <span className="stat-icon blue">
                      <FileText size={16} />
                    </span>
                  </div>
                  <strong>{reportSummary.entries}</strong>
                  <small>In selected range</small>
                </div>
                <div className="stat-card">
                  <div className="stat-top">
                    <span>Total time</span>
                    <span className="stat-icon violet">
                      <Timer size={16} />
                    </span>
                  </div>
                  <strong>{formatDuration(reportSummary.minutes)}</strong>
                  <small>Combined duration</small>
                </div>
                <div className="stat-card">
                  <div className="stat-top">
                    <span>Completed</span>
                    <span className="stat-icon green">
                      <CheckCircle2 size={16} />
                    </span>
                  </div>
                  <strong>{reportSummary.completed}</strong>
                  <small>Finished tasks</small>
                </div>
                <div className="stat-card">
                  <div className="stat-top">
                    <span>Blocked</span>
                    <span className="stat-icon orange">
                      <AlertTriangle size={16} />
                    </span>
                  </div>
                  <strong>{reportSummary.blocked}</strong>
                  <small>Flagged blockers</small>
                </div>
              </div>

              <section className="panel">
                <div className="section-head">
                  <div>
                    <h3>Work history</h3>
                    <p>
                      {repLoading
                        ? "Refreshing records…"
                        : `${repLogs.length} matching records`}
                    </p>
                  </div>
                </div>
                <LogTable
                  logs={repLogs}
                  admin={isAdmin}
                  emptyText="No work entries match these filters."
                  onEdit={startEditLog}
                  onDelete={requestDeleteLog}
                  editingId={editingLogId}
                />
              </section>
            </>
          )}
        </div>
      </main>

      {/* ---------- Modals ---------- */}
      {showEmpModal && (
        <Modal
          title={editingEmp ? "Edit employee" : "Create employee profile"}
          subtitle={
            editingEmp
              ? `Update details for ${editingEmp.email}`
              : "Employees sign in with the credentials you create."
          }
          close={() => setShowEmpModal(false)}
        >
          <form onSubmit={saveEmployee}>
            <label>
              Full name
              <input
                required
                value={empName}
                onChange={(e) => setEmpName(e.target.value)}
                placeholder="Employee name"
              />
            </label>
            {!editingEmp && (
              <label>
                Work email
                <input
                  type="email"
                  required
                  value={empEmail}
                  onChange={(e) => setEmpEmail(e.target.value)}
                  placeholder="name@company.com"
                />
              </label>
            )}
            <label>
              Department
              <input
                value={empDept}
                onChange={(e) => setEmpDept(e.target.value)}
                placeholder="Engineering, Design, Operations…"
              />
            </label>
            <label>
              <span>
                {editingEmp ? "Reset password " : "Temporary password "}
                {editingEmp && <span className="optional">OPTIONAL</span>}
              </span>
              <input
                type="password"
                minLength={10}
                required={!editingEmp}
                value={empPassword}
                onChange={(e) => setEmpPassword(e.target.value)}
                placeholder={
                  editingEmp ? "Leave blank to keep current password" : "At least 10 characters"
                }
              />
            </label>
            <button className="primary full" disabled={busy}>
              {busy ? "Saving…" : editingEmp ? "Save changes" : "Create profile"}
            </button>
          </form>
        </Modal>
      )}

      {showProjModal && (
        <Modal
          title={editingProj ? "Edit project" : "Create project"}
          close={() => setShowProjModal(false)}
        >
          <form onSubmit={saveProject}>
            <label>
              Project name
              <input
                required
                value={projName}
                onChange={(e) => setProjName(e.target.value)}
                placeholder="e.g. Digital Twin Platform"
              />
            </label>
            <label>
              Description
              <textarea
                rows={3}
                value={projDesc}
                onChange={(e) => setProjDesc(e.target.value)}
                placeholder="What is this project about?"
              />
            </label>
            <div className="color-field">
              <span className="field-label">Color tag</span>
              <div className="color-swatches">
                {PROJECT_COLORS.map((c) => (
                  <button
                    type="button"
                    key={c}
                    className={`swatch ${projColor === c ? "selected" : ""}`}
                    style={{ background: c }}
                    onClick={() => setProjColor(c)}
                    aria-label={`Select color ${c}`}
                  />
                ))}
              </div>
            </div>
            <button className="primary full" disabled={busy}>
              {busy ? "Saving…" : editingProj ? "Save changes" : "Create project"}
            </button>
          </form>
        </Modal>
      )}

      {showPwModal && (
        <Modal
          title="Change password"
          subtitle="Choose a strong password of at least 10 characters."
          close={() => setShowPwModal(false)}
          size="sm"
        >
          <form onSubmit={changePassword}>
            <label>
              Current password
              <input
                type="password"
                required
                autoComplete="current-password"
                value={currentPw}
                onChange={(e) => setCurrentPw(e.target.value)}
              />
            </label>
            <label>
              New password
              <input
                type="password"
                required
                minLength={10}
                autoComplete="new-password"
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                placeholder="At least 10 characters"
              />
            </label>
            <label>
              Confirm new password
              <input
                type="password"
                required
                minLength={10}
                autoComplete="new-password"
                value={confirmPw}
                onChange={(e) => setConfirmPw(e.target.value)}
              />
            </label>
            <button className="primary full" disabled={busy}>
              {busy ? "Updating…" : "Update password"}
            </button>
          </form>
        </Modal>
      )}

      {confirmState && (
        <ConfirmDialog
          title={confirmState.title}
          message={confirmState.message}
          confirmLabel={confirmState.confirmLabel}
          danger={confirmState.danger}
          busy={busy}
          onCancel={() => setConfirmState(null)}
          onConfirm={async () => {
            setBusy(true);
            setError("");
            try {
              await confirmState.onConfirm();
              setConfirmState(null);
            } catch (err) {
              setError(err instanceof Error ? err.message : "Action failed");
              setConfirmState(null);
            } finally {
              setBusy(false);
            }
          }}
        />
      )}
    </div>
  );
}
