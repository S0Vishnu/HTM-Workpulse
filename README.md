# WorkPulse

Internal work management for admin-created employee accounts, projects, hourly reports, and flexible time entries.

## Stack
- **Client:** React 18 + TypeScript + Vite + SCSS (`client/`)
- **API:** Express + MongoDB + Mongoose (`server/`)
- **Auth:** JWT authentication + bcrypt password hashing
- **Desktop:** Electron shell (`desktop/`)
- **Containers:** Docker multi-stage builds + Nginx reverse proxy + Docker Compose

## Key Features
- **Overview Dashboard:** Real date-scoped stats, 7-day logged hours trend chart (clickable days), project breakdown bars, and an interactive daily hourly coverage strip (`08:00–19:00`).
- **Work Logs:** Fixed hourly slots (auto-flags already-logged slots for quick updates) and flexible start/end entries with live duration calculation and validation. Full edit and delete support with confirmation dialogs.
- **Employees (Admin):** Create accounts, view daily/total logged time & last active date, edit name/department, reset temporary passwords, and activate/deactivate access.
- **Projects (Admin):** Color-coded projects with entry/hour totals, editing, and archive/restore support.
- **Reports:** Filter by date range, project, status, mode, employee (admin), and search text. One-click formula-safe CSV export.
- **Account Security:** Built-in change-password flow, `/api/health` endpoint, startup env validation, security headers, centralized error handling, and graceful shutdown.

## Run with Docker Compose
1. Copy the root environment template and customize secrets:
   ```bash
   cp .env.example .env
   ```
   Make sure to replace `JWT_SECRET` and `ADMIN_PASSWORD` with strong values.
2. Build and start MongoDB, the API server, and the web client:
   ```bash
   docker compose up --build -d
   ```
3. Open `http://localhost:5173`.
   - Web client (Nginx): `http://localhost:5173` (proxies `/api` → `server:4000`)
   - API directly: `http://localhost:4000/api/health`
   - MongoDB data persists in the `mongo_data` Docker volume.
4. Stop services:
   ```bash
   docker compose down
   ```
   Add `-v` only if you want to remove the database volume.

### Individual Docker builds (from repo root)
```bash
docker build -f server/Dockerfile -t workpulse-server .
docker build -f client/Dockerfile -t workpulse-client .
```

## Run locally
1. Install Node.js 20+ and MongoDB (local or Atlas).
2. Copy `server/.env.example` to `server/.env` and configure values (`JWT_SECRET` must be at least 16 characters).
3. From the repository root, run `npm install`.
4. Run `npm run dev`.
5. Open `http://localhost:5173`. Vite proxies `/api` requests to `http://localhost:4000` automatically.

The first admin is bootstrapped from `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` on server startup. Employees cannot self-register; admins create accounts from the **Employees** screen.

## Build & Desktop
- Build the client for production: `npm run build`
- Start the API in production mode: `npm start`
- Launch the Electron shell (after starting the web app & API): `npm run desktop`

## API Endpoints
| Method | Route | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Server & MongoDB health status |
| `POST` | `/api/auth/login` | Public | Sign in and receive a JWT |
| `GET` | `/api/me` | Auth | Current user profile |
| `PATCH` | `/api/me/password` | Auth | Update own password |
| `GET` | `/api/dashboard?date=YYYY-MM-DD` | Auth | Daily metrics, 7-day trend, project & hour breakdown |
| `GET` | `/api/logs` | Auth | List work logs (supports `date`, `from`, `to`, `project`, `status`, `mode`, `employee`, `q`, `limit`) |
| `GET` | `/api/logs/export` | Auth | Download matching logs as CSV |
| `POST` | `/api/logs` | Auth | Create entry (upserts for hourly slot) |
| `PATCH` | `/api/logs/:id` | Owner / Admin | Edit an existing entry |
| `DELETE` | `/api/logs/:id` | Owner / Admin | Delete an entry |
| `GET` | `/api/projects` | Auth | List projects with entry/time totals (`?includeArchived=true` for admins) |
| `POST` / `PATCH` | `/api/projects` / `/api/projects/:id` | Admin | Create, edit, archive/restore projects |
| `GET` / `POST` / `PATCH` | `/api/employees` / `/api/employees/:id` | Admin | List (with stats), create, edit, reset password, deactivate/activate |

## Production Checklist
Use HTTPS, a strong random `JWT_SECRET`, rate limiting, audit logging, automated MongoDB backups, email-based password reset, and a managed MongoDB deployment. Review local labor and privacy requirements before using productivity metrics for employment decisions.
