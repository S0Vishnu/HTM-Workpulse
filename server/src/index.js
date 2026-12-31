import express from "express";
import mongoose from "mongoose";
import cors from "cors";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import dotenv from "dotenv";

dotenv.config();

const PORT = Number(process.env.PORT) || 4000;
const MONGODB_URI = process.env.MONGODB_URI;
const JWT_SECRET = process.env.JWT_SECRET;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const VALID_STATUSES = ["completed", "progress", "blocked"];
const VALID_MODES = ["hourly", "flexible"];
const PROJECT_COLORS = ["#5368e8", "#7c5ce6", "#16a374", "#d97706", "#0284c7", "#db2777"];

if (!MONGODB_URI) {
  console.error("Missing required environment variable: MONGODB_URI");
  process.exit(1);
}
if (!JWT_SECRET || JWT_SECRET.length < 16) {
  console.error("Missing or weak JWT_SECRET (must be at least 16 characters)");
  process.exit(1);
}
if (process.env.NODE_ENV === "production" && JWT_SECRET.includes("replace-with")) {
  console.error("Refusing to start in production with the placeholder JWT_SECRET");
  process.exit(1);
}

const app = express();
app.disable("x-powered-by");

const allowedOrigins = (process.env.CLIENT_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, cb) {
      if (!origin || allowedOrigins.includes("*") || allowedOrigins.includes(origin)) {
        return cb(null, true);
      }
      return cb(new Error("Origin not allowed by CORS"));
    },
  })
);

app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

app.use(express.json({ limit: "256kb" }));

// ---------- Schemas ----------
const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ["admin", "employee"], default: "employee" },
    active: { type: Boolean, default: true },
    department: { type: String, default: "", trim: true },
  },
  { timestamps: true }
);

const projectSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, default: "", trim: true },
    color: { type: String, default: "#5368e8" },
    status: { type: String, enum: ["active", "archived"], default: "active" },
  },
  { timestamps: true }
);

const logSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
    mode: { type: String, enum: VALID_MODES, required: true },
    date: { type: String, required: true },
    hour: { type: Number, min: 0, max: 23 },
    startTime: { type: String },
    endTime: { type: String },
    durationMinutes: { type: Number, min: 1, max: 1440, default: 60 },
    description: { type: String, required: true, trim: true },
    status: { type: String, enum: VALID_STATUSES, default: "progress" },
    blocker: { type: String, default: "", trim: true },
  },
  { timestamps: true }
);

logSchema.index(
  { employee: 1, date: 1, hour: 1 },
  { unique: true, partialFilterExpression: { mode: "hourly" } }
);
logSchema.index({ date: -1, createdAt: -1 });
logSchema.index({ employee: 1, date: -1 });
logSchema.index({ project: 1, date: -1 });

const User = mongoose.model("User", userSchema);
const Project = mongoose.model("Project", projectSchema);
const WorkLog = mongoose.model("WorkLog", logSchema);

// ---------- Helpers ----------
const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);

const todayISO = () => new Date().toISOString().slice(0, 10);

const parseTimeToMinutes = (hhmm) => {
  if (typeof hhmm !== "string" || !TIME_RE.test(hhmm)) return null;
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

const shiftDate = (dateStr, deltaDays) => {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
};

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const csvCell = (val) => {
  let str = String(val ?? "");
  if (/^[=+\-@\t\r]/.test(str)) str = "'" + str;
  if (/[",\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
};

const publicUser = (u) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role,
  department: u.department || "",
  active: u.active,
});

const buildLogFilter = (user, query) => {
  const filter = {};
  if (user.role === "admin") {
    if (query.employee && isValidId(query.employee)) {
      filter.employee = new mongoose.Types.ObjectId(query.employee);
    }
  } else {
    filter.employee = user._id;
  }

  if (typeof query.date === "string" && DATE_RE.test(query.date)) {
    filter.date = query.date;
  } else if (query.from || query.to) {
    filter.date = {};
    if (typeof query.from === "string" && DATE_RE.test(query.from)) {
      filter.date.$gte = query.from;
    }
    if (typeof query.to === "string" && DATE_RE.test(query.to)) {
      filter.date.$lte = query.to;
    }
    if (!Object.keys(filter.date).length) delete filter.date;
  }

  if (query.project && isValidId(query.project)) {
    filter.project = new mongoose.Types.ObjectId(query.project);
  }
  if (typeof query.status === "string" && VALID_STATUSES.includes(query.status)) {
    filter.status = query.status;
  }
  if (typeof query.mode === "string" && VALID_MODES.includes(query.mode)) {
    filter.mode = query.mode;
  }
  if (typeof query.q === "string" && query.q.trim()) {
    const rx = new RegExp(escapeRegex(query.q.trim()), "i");
    filter.$or = [{ description: rx }, { blocker: rx }];
  }
  return filter;
};

// ---------- Middleware ----------
const auth = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) {
    return res.status(401).json({ message: "Please sign in again" });
  }
  const token = header.slice(7).trim();
  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET);
  } catch {
    return res.status(401).json({ message: "Please sign in again" });
  }
  const user = await User.findById(payload.id);
  if (!user || !user.active) {
    return res.status(401).json({ message: "Account unavailable" });
  }
  req.user = user;
  next();
});

const adminOnly = (req, res, next) =>
  req.user.role === "admin"
    ? next()
    : res.status(403).json({ message: "Admin access required" });

// ---------- Health ----------
app.get("/api/health", (_req, res) => {
  const connected = mongoose.connection.readyState === 1;
  res.status(connected ? 200 : 503).json({
    status: connected ? "ok" : "degraded",
    db: connected ? "connected" : "disconnected",
    uptime: Math.round(process.uptime()),
  });
});

// ---------- Auth & Account ----------
app.post(
  "/api/auth/login",
  asyncHandler(async (req, res) => {
    const email = String(req.body.email || "").toLowerCase().trim();
    const password = String(req.body.password || "");
    if (!email || !password) {
      return res.status(400).json({ message: "Email and password are required" });
    }
    const user = await User.findOne({ email });
    if (!user || !user.active || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ message: "Invalid email or password" });
    }
    const token = jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: "12h" });
    res.json({ token, user: publicUser(user) });
  })
);

app.get("/api/me", auth, (req, res) => res.json(publicUser(req.user)));

app.patch(
  "/api/me/password",
  auth,
  asyncHandler(async (req, res) => {
    const currentPassword = String(req.body.currentPassword || "");
    const newPassword = String(req.body.newPassword || "");
    if (!currentPassword || newPassword.length < 10) {
      return res
        .status(400)
        .json({ message: "Current password and a new password of at least 10 characters are required" });
    }
    if (currentPassword === newPassword) {
      return res.status(400).json({ message: "New password must be different from your current password" });
    }
    const ok = await bcrypt.compare(currentPassword, req.user.passwordHash);
    if (!ok) return res.status(400).json({ message: "Current password is incorrect" });
    req.user.passwordHash = await bcrypt.hash(newPassword, 12);
    await req.user.save();
    res.json({ message: "Password updated" });
  })
);

// ---------- Employees (Admin) ----------
app.get(
  "/api/employees",
  auth,
  adminOnly,
  asyncHandler(async (req, res) => {
    const today = typeof req.query.date === "string" && DATE_RE.test(req.query.date)
      ? req.query.date
      : todayISO();

    const [employees, stats] = await Promise.all([
      User.find({ role: "employee" }).select("-passwordHash").sort({ active: -1, name: 1 }).lean(),
      WorkLog.aggregate([
        {
          $group: {
            _id: "$employee",
            entryCount: { $sum: 1 },
            totalMinutes: { $sum: { $ifNull: ["$durationMinutes", 60] } },
            todayMinutes: {
              $sum: {
                $cond: [{ $eq: ["$date", today] }, { $ifNull: ["$durationMinutes", 60] }, 0],
              },
            },
            lastLogDate: { $max: "$date" },
          },
        },
      ]),
    ]);

    const statMap = new Map(stats.map((s) => [String(s._id), s]));
    res.json(
      employees.map((e) => {
        const s = statMap.get(String(e._id));
        return {
          ...e,
          entryCount: s?.entryCount || 0,
          totalMinutes: s?.totalMinutes || 0,
          todayMinutes: s?.todayMinutes || 0,
          lastLogDate: s?.lastLogDate || null,
        };
      })
    );
  })
);

app.post(
  "/api/employees",
  auth,
  adminOnly,
  asyncHandler(async (req, res) => {
    const name = String(req.body.name || "").trim();
    const email = String(req.body.email || "").toLowerCase().trim();
    const password = String(req.body.password || "");
    const department = String(req.body.department || "").trim();

    if (!name || !EMAIL_RE.test(email) || password.length < 10) {
      return res.status(400).json({
        message: "Valid name, email, and a password of at least 10 characters are required",
      });
    }
    const user = await User.create({
      name,
      email,
      department,
      passwordHash: await bcrypt.hash(password, 12),
      role: "employee",
    });
    res.status(201).json(publicUser(user));
  })
);

app.patch(
  "/api/employees/:id",
  auth,
  adminOnly,
  asyncHandler(async (req, res) => {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ message: "Invalid employee ID" });
    }
    const allowed = {};
    if (typeof req.body.active === "boolean") allowed.active = req.body.active;
    if (typeof req.body.name === "string" && req.body.name.trim()) {
      allowed.name = req.body.name.trim();
    }
    if (typeof req.body.department === "string") {
      allowed.department = req.body.department.trim();
    }
    if (typeof req.body.password === "string" && req.body.password.length > 0) {
      if (req.body.password.length < 10) {
        return res.status(400).json({ message: "Password must be at least 10 characters" });
      }
      allowed.passwordHash = await bcrypt.hash(req.body.password, 12);
    }
    const user = await User.findOneAndUpdate(
      { _id: req.params.id, role: "employee" },
      allowed,
      { new: true, runValidators: true }
    ).select("-passwordHash");
    if (!user) return res.status(404).json({ message: "Employee not found" });
    res.json(user);
  })
);

// ---------- Projects ----------
app.get(
  "/api/projects",
  auth,
  asyncHandler(async (req, res) => {
    const includeArchived = req.user.role === "admin" && req.query.includeArchived === "true";
    const filter = includeArchived ? {} : { status: "active" };
    const logMatch = req.user.role === "admin" ? {} : { employee: req.user._id };

    const [projects, stats] = await Promise.all([
      Project.find(filter).sort({ status: 1, name: 1 }).lean(),
      WorkLog.aggregate([
        { $match: logMatch },
        {
          $group: {
            _id: "$project",
            entryCount: { $sum: 1 },
            totalMinutes: { $sum: { $ifNull: ["$durationMinutes", 60] } },
          },
        },
      ]),
    ]);

    const statMap = new Map(stats.map((s) => [String(s._id), s]));
    res.json(
      projects.map((p) => {
        const s = statMap.get(String(p._id));
        return {
          ...p,
          color: p.color || "#5368e8",
          entryCount: s?.entryCount || 0,
          totalMinutes: s?.totalMinutes || 0,
        };
      })
    );
  })
);

app.post(
  "/api/projects",
  auth,
  adminOnly,
  asyncHandler(async (req, res) => {
    const name = String(req.body.name || "").trim();
    const description = String(req.body.description || "").trim();
    if (!name) return res.status(400).json({ message: "Project name is required" });
    const count = await Project.countDocuments();
    const color =
      typeof req.body.color === "string" && COLOR_RE.test(req.body.color)
        ? req.body.color
        : PROJECT_COLORS[count % PROJECT_COLORS.length];
    const project = await Project.create({ name, description, color });
    res.status(201).json({ ...project.toObject(), entryCount: 0, totalMinutes: 0 });
  })
);

app.patch(
  "/api/projects/:id",
  auth,
  adminOnly,
  asyncHandler(async (req, res) => {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ message: "Invalid project ID" });
    }
    const allowed = {};
    if (typeof req.body.name === "string") {
      if (!req.body.name.trim()) return res.status(400).json({ message: "Project name cannot be empty" });
      allowed.name = req.body.name.trim();
    }
    if (typeof req.body.description === "string") allowed.description = req.body.description.trim();
    if (typeof req.body.status === "string" && ["active", "archived"].includes(req.body.status)) {
      allowed.status = req.body.status;
    }
    if (typeof req.body.color === "string" && COLOR_RE.test(req.body.color)) {
      allowed.color = req.body.color;
    }
    const project = await Project.findByIdAndUpdate(req.params.id, allowed, {
      new: true,
      runValidators: true,
    });
    if (!project) return res.status(404).json({ message: "Project not found" });
    res.json(project);
  })
);

// ---------- Work Logs ----------
const validateLogPayload = async (body, { requireActiveProject = true } = {}) => {
  const { project, mode, date, hour, startTime, endTime, description, status, blocker } = body;
  if (!project || !isValidId(project)) return { error: "Please select a valid project" };
  if (!VALID_MODES.includes(mode)) return { error: "Mode must be hourly or flexible" };
  if (typeof date !== "string" || !DATE_RE.test(date)) return { error: "Please provide a valid date (YYYY-MM-DD)" };
  const cleanDesc = String(description || "").trim();
  if (!cleanDesc) return { error: "Work description is required" };
  const cleanStatus = VALID_STATUSES.includes(status) ? status : "progress";
  const cleanBlocker = String(blocker || "").trim();

  const projectFilter = requireActiveProject ? { _id: project, status: "active" } : { _id: project };
  if (!(await Project.exists(projectFilter))) {
    return { error: requireActiveProject ? "Choose an active project" : "Project not found" };
  }

  const data = {
    project,
    mode,
    date,
    description: cleanDesc,
    status: cleanStatus,
    blocker: cleanBlocker,
  };

  if (mode === "hourly") {
    const h = Number(hour);
    if (!Number.isInteger(h) || h < 0 || h > 23) {
      return { error: "Choose a valid hourly slot (00–23)" };
    }
    data.hour = h;
    data.durationMinutes = 60;
    data.startTime = undefined;
    data.endTime = undefined;
  } else {
    const startMin = parseTimeToMinutes(startTime);
    const endMin = parseTimeToMinutes(endTime);
    if (startMin === null || endMin === null) {
      return { error: "Flexible entries need valid start and end times" };
    }
    if (endMin <= startMin) {
      return { error: "End time must be after start time" };
    }
    data.startTime = startTime;
    data.endTime = endTime;
    data.durationMinutes = endMin - startMin;
    data.hour = undefined;
  }
  return { data };
};

app.get(
  "/api/logs",
  auth,
  asyncHandler(async (req, res) => {
    const filter = buildLogFilter(req.user, req.query);
    const limit = Math.min(1000, Math.max(1, Number(req.query.limit) || 500));
    const logs = await WorkLog.find(filter)
      .populate("employee", "name email department")
      .populate("project", "name color status")
      .sort({ date: -1, hour: -1, startTime: -1, createdAt: -1 })
      .limit(limit);
    res.json(logs);
  })
);

app.get(
  "/api/logs/export",
  auth,
  asyncHandler(async (req, res) => {
    const filter = buildLogFilter(req.user, req.query);
    const logs = await WorkLog.find(filter)
      .populate("employee", "name email department")
      .populate("project", "name")
      .sort({ date: -1, hour: -1, createdAt: -1 })
      .limit(5000);

    const header = [
      "Date",
      "Employee",
      "Email",
      "Department",
      "Project",
      "Mode",
      "Time",
      "Duration (min)",
      "Status",
      "Description",
      "Blockers",
    ];
    const rows = logs.map((l) => {
      const timeLabel =
        l.mode === "hourly"
          ? `${String(l.hour).padStart(2, "0")}:00-${String((l.hour + 1) % 24).padStart(2, "0")}:00`
          : `${l.startTime}-${l.endTime}`;
      return [
        l.date,
        l.employee?.name || "",
        l.employee?.email || "",
        l.employee?.department || "",
        l.project?.name || "",
        l.mode,
        timeLabel,
        l.durationMinutes ?? 60,
        l.status,
        l.description,
        l.blocker || "",
      ]
        .map(csvCell)
        .join(",");
    });

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="workpulse-logs-${todayISO()}.csv"`);
    res.send([header.join(","), ...rows].join("\n"));
  })
);

app.post(
  "/api/logs",
  auth,
  asyncHandler(async (req, res) => {
    const { data, error } = await validateLogPayload(req.body);
    if (error) return res.status(400).json({ message: error });
    data.employee = req.user.id;

    let log;
    let updated = false;
    if (data.mode === "hourly") {
      const existing = await WorkLog.findOne({
        employee: req.user.id,
        date: data.date,
        hour: data.hour,
        mode: "hourly",
      });
      if (existing) {
        Object.assign(existing, data);
        await existing.save();
        log = existing;
        updated = true;
      } else {
        log = await WorkLog.create(data);
      }
    } else {
      log = await WorkLog.create(data);
    }

    await log.populate([
      { path: "employee", select: "name email department" },
      { path: "project", select: "name color status" },
    ]);
    res.status(updated ? 200 : 201).json(log);
  })
);

app.patch(
  "/api/logs/:id",
  auth,
  asyncHandler(async (req, res) => {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ message: "Invalid log ID" });
    }
    const existing = await WorkLog.findById(req.params.id);
    if (!existing) return res.status(404).json({ message: "Work entry not found" });
    if (req.user.role !== "admin" && String(existing.employee) !== req.user.id) {
      return res.status(403).json({ message: "You can only edit your own entries" });
    }

    const merged = {
      project: req.body.project ?? String(existing.project),
      mode: req.body.mode ?? existing.mode,
      date: req.body.date ?? existing.date,
      hour: req.body.hour ?? existing.hour,
      startTime: req.body.startTime ?? existing.startTime,
      endTime: req.body.endTime ?? existing.endTime,
      description: req.body.description ?? existing.description,
      status: req.body.status ?? existing.status,
      blocker: req.body.blocker ?? existing.blocker,
    };

    const { data, error } = await validateLogPayload(merged, {
      requireActiveProject: String(merged.project) !== String(existing.project),
    });
    if (error) return res.status(400).json({ message: error });

    existing.project = data.project;
    existing.mode = data.mode;
    existing.date = data.date;
    existing.description = data.description;
    existing.status = data.status;
    existing.blocker = data.blocker;
    existing.durationMinutes = data.durationMinutes;
    existing.hour = data.hour;
    existing.startTime = data.startTime;
    existing.endTime = data.endTime;

    await existing.save();
    await existing.populate([
      { path: "employee", select: "name email department" },
      { path: "project", select: "name color status" },
    ]);
    res.json(existing);
  })
);

app.delete(
  "/api/logs/:id",
  auth,
  asyncHandler(async (req, res) => {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ message: "Invalid log ID" });
    }
    const existing = await WorkLog.findById(req.params.id);
    if (!existing) return res.status(404).json({ message: "Work entry not found" });
    if (req.user.role !== "admin" && String(existing.employee) !== req.user.id) {
      return res.status(403).json({ message: "You can only delete your own entries" });
    }
    await existing.deleteOne();
    res.json({ deleted: true, id: req.params.id });
  })
);

// ---------- Dashboard ----------
app.get(
  "/api/dashboard",
  auth,
  asyncHandler(async (req, res) => {
    const date =
      typeof req.query.date === "string" && DATE_RE.test(req.query.date)
        ? req.query.date
        : todayISO();
    const weekStart = shiftDate(date, -6);

    const dayFilter = req.user.role === "admin" ? { date } : { date, employee: req.user._id };
    const weekFilter =
      req.user.role === "admin"
        ? { date: { $gte: weekStart, $lte: date } }
        : { date: { $gte: weekStart, $lte: date }, employee: req.user._id };

    const [dayLogs, weekLogs, activeEmployees] = await Promise.all([
      WorkLog.find(dayFilter)
        .populate("employee", "name email department")
        .populate("project", "name color")
        .sort({ hour: 1, startTime: 1, createdAt: -1 })
        .lean(),
      WorkLog.aggregate([
        { $match: weekFilter },
        {
          $group: {
            _id: "$date",
            minutes: { $sum: { $ifNull: ["$durationMinutes", 60] } },
            entries: { $sum: 1 },
          },
        },
      ]),
      req.user.role === "admin"
        ? User.countDocuments({ role: "employee", active: true })
        : Promise.resolve(1),
    ]);

    const projectMap = new Map();
    const hourMap = new Map();
    let totalMinutes = 0;
    let completed = 0;
    let inProgress = 0;
    let blocked = 0;
    let hourlyEntries = 0;
    let flexibleEntries = 0;

    for (const log of dayLogs) {
      const mins = log.durationMinutes ?? 60;
      totalMinutes += mins;
      if (log.status === "completed") completed++;
      else if (log.status === "blocked") blocked++;
      else inProgress++;

      if (log.mode === "hourly") {
        hourlyEntries++;
        const h = log.hour ?? 0;
        const curr = hourMap.get(h) || { hour: h, entries: 0, minutes: 0 };
        curr.entries++;
        curr.minutes += mins;
        hourMap.set(h, curr);
      } else {
        flexibleEntries++;
      }

      const pid = String(log.project?._id || "unknown");
      const pEntry = projectMap.get(pid) || {
        projectId: pid,
        name: log.project?.name || "Unknown",
        color: log.project?.color || "#5368e8",
        minutes: 0,
        entries: 0,
      };
      pEntry.minutes += mins;
      pEntry.entries++;
      projectMap.set(pid, pEntry);
    }

    const weekMap = new Map(weekLogs.map((w) => [w._id, w]));
    const weekTrend = Array.from({ length: 7 }, (_, i) => {
      const d = shiftDate(weekStart, i);
      const w = weekMap.get(d);
      return { date: d, minutes: w?.minutes || 0, entries: w?.entries || 0 };
    });

    res.json({
      date,
      employees: activeEmployees,
      entries: dayLogs.length,
      hourlyEntries,
      flexibleEntries,
      completed,
      inProgress,
      blocked,
      totalMinutes,
      byProject: [...projectMap.values()].sort((a, b) => b.minutes - a.minutes),
      hourlySlots: [...hourMap.values()].sort((a, b) => a.hour - b.hour),
      weekTrend,
      logs: dayLogs,
    });
  })
);

// ---------- Error handling ----------
app.use("/api", (_req, res) => res.status(404).json({ message: "API route not found" }));

app.use((err, _req, res, _next) => {
  if (err?.message === "Origin not allowed by CORS") {
    return res.status(403).json({ message: err.message });
  }
  if (err?.code === 11000) {
    if (err.keyPattern?.email) {
      return res.status(409).json({ message: "An account with this email already exists" });
    }
    if (err.keyPattern?.hour !== undefined) {
      return res.status(409).json({ message: "A report for that date and hour slot already exists" });
    }
    return res.status(409).json({ message: "Duplicate record conflict" });
  }
  if (err?.name === "CastError") {
    return res.status(400).json({ message: "Invalid identifier format" });
  }
  if (err?.name === "ValidationError") {
    return res.status(400).json({ message: Object.values(err.errors).map((e) => e.message).join(", ") });
  }
  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({ message: "Invalid JSON request body" });
  }
  console.error("Unhandled server error:", err);
  res.status(500).json({ message: "Unexpected server error" });
});

// ---------- Startup & shutdown ----------
let server;
const start = async () => {
  await mongoose.connect(MONGODB_URI);
  const email = process.env.ADMIN_EMAIL?.toLowerCase().trim();
  const password = process.env.ADMIN_PASSWORD;
  if (email && password && !(await User.exists({ email }))) {
    await User.create({
      name: process.env.ADMIN_NAME?.trim() || "WorkPulse Admin",
      email,
      role: "admin",
      passwordHash: await bcrypt.hash(password, 12),
    });
    console.log(`Initial admin created: ${email}`);
  }
  server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`WorkPulse API listening on http://0.0.0.0:${PORT}`);
  });
};

const shutdown = (signal) => {
  console.log(`Received ${signal}, shutting down gracefully...`);
  const closeDb = () => mongoose.connection.close(false).then(() => process.exit(0));
  if (server) server.close(closeDb);
  else closeDb();
  setTimeout(() => process.exit(1), 10000).unref();
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
