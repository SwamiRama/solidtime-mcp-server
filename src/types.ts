export interface User {
  id: string;
  name: string;
  email: string;
  timezone: string;
  week_start: string;
}

export interface PersonalMembership {
  id: string;
  organization: {
    id: string;
    name: string;
    currency: string;
  };
  role: string;
}

export type TimeEntryType = "work" | "break";

export interface TimeEntry {
  id: string;
  start: string;
  end: string | null;
  duration: number | null;
  description: string | null;
  billable: boolean;
  tags: string[];
  project_id: string | null;
  task_id: string | null;
  organization_id: string;
  user_id: string;
  type?: TimeEntryType;
}

export interface TimeEntryReportGroup {
  key: string | null;
  seconds: number;
  cost: number | null;
  grouped_type: string | null;
  grouped_data: null | TimeEntryReportGroup[];
}

export interface TimeEntryReport {
  grouped_type: string | null;
  grouped_data: null | TimeEntryReportGroup[];
  seconds: number;
  cost: number | null;
}

export interface Project {
  id: string;
  name: string;
  color: string;
  is_billable: boolean;
  is_archived: boolean;
  is_public?: boolean;
  billable_rate: number | null;
  estimated_time: number | null;
  spent_time: number;
  client_id: string | null;
}

export interface Client {
  id: string;
  name: string;
  is_archived: boolean;
}

export interface Tag {
  id: string;
  name: string;
}

export interface Task {
  id: string;
  name: string;
  is_done: boolean;
  project_id: string;
  estimated_time: number | null;
  spent_time: number;
}

/** Page-based collection (projects, clients, tags, tasks, members). */
export interface PaginatedResponse<T> {
  data: T[];
  meta?: {
    current_page?: number;
    last_page?: number;
    per_page?: number;
    total?: number;
  };
}

/** Offset-based collection (time entries). */
export interface TimeEntryListResponse {
  data: TimeEntry[];
  meta?: { total?: number };
}

export interface ApiError {
  message: string;
  errors?: Record<string, string[]>;
}
