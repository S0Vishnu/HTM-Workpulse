export type Role = "admin" | "employee";
export type LogMode = "hourly" | "flexible";
export type LogStatus = "completed" | "progress" | "blocked";
export type ProjectStatus = "active" | "archived";

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  department?: string;
  active?: boolean;
}

export interface Employee extends Omit<User, "id"> {
  _id: string;
  active: boolean;
  entryCount: number;
  totalMinutes: number;
  todayMinutes: number;
  lastLogDate: string | null;
}

export interface Project {
  _id: string;
  name: string;
  description?: string;
  color: string;
  status: ProjectStatus;
  entryCount: number;
  totalMinutes: number;
}

export interface WorkLog {
  _id: string;
  mode: LogMode;
  date: string;
  hour?: number;
  startTime?: string;
  endTime?: string;
  durationMinutes?: number;
  description: string;
  status: LogStatus;
  blocker?: string;
  employee?: { _id?: string; name: string; email?: string; department?: string };
  project?: { _id?: string; name: string; color?: string; status?: ProjectStatus };
  createdAt?: string;
}

export interface DashboardData {
  date: string;
  employees: number;
  entries: number;
  hourlyEntries: number;
  flexibleEntries: number;
  completed: number;
  inProgress: number;
  blocked: number;
  totalMinutes: number;
  byProject: Array<{
    projectId: string;
    name: string;
    color: string;
    minutes: number;
    entries: number;
  }>;
  hourlySlots: Array<{
    hour: number;
    entries: number;
    minutes: number;
  }>;
  weekTrend: Array<{
    date: string;
    minutes: number;
    entries: number;
  }>;
  logs: WorkLog[];
}

export type PageName = "Overview" | "Work logs" | "Employees" | "Projects" | "Reports";
