import { DEFAULT_API_URL, PAGINATION } from "./constants.js";
import type { PaginatedResponse } from "./types.js";

export class SolidTimeApiError extends Error {
  constructor(
    public status: number,
    public body: unknown
  ) {
    super(getErrorMessage(status, body));
    this.name = "SolidTimeApiError";
  }
}

function getErrorMessage(status: number, body: unknown): string {
  const detail = typeof body === "object" && body !== null ? JSON.stringify(body) : String(body);

  switch (status) {
    case 401:
      return "Authentication failed. Verify your SOLIDTIME_API_TOKEN is valid.";
    case 403: {
      const apiMessage = extractMessage(body);
      return (
        "Permission denied. Your role in this organization does not allow this action" +
        (apiMessage ? ` (${apiMessage})` : "") +
        ". Viewing other members' time entries requires a manager, admin or owner role."
      );
    }
    case 404:
      return "Resource not found. Use the list tools (e.g. solidtime_list_projects) to find valid IDs.";
    case 422:
      return `Validation error: ${formatValidationErrors(body)}`;
    case 429:
      return "Rate limited. Wait a moment and try again.";
    default:
      if (status >= 500) return `SolidTime server error (${status}). Try again later.`;
      return `API error ${status}: ${extractMessage(body) ?? detail}`;
  }
}

function extractMessage(body: unknown): string | null {
  if (typeof body === "object" && body !== null && "message" in body) {
    const message = (body as { message: unknown }).message;
    if (typeof message === "string" && message.length > 0) return message;
  }
  return null;
}

function formatValidationErrors(body: unknown): string {
  if (typeof body !== "object" || body === null) return String(body);
  const obj = body as Record<string, unknown>;
  if (obj.errors && typeof obj.errors === "object") {
    return Object.entries(obj.errors as Record<string, string[]>)
      .map(([field, msgs]) => `${field}: ${msgs.join(", ")}`)
      .join("; ");
  }
  if (obj.message) return String(obj.message);
  return JSON.stringify(body);
}

export class ApiClient {
  private baseUrl: string;
  private token: string;

  constructor(baseUrl: string | undefined, token: string) {
    this.baseUrl = (baseUrl || DEFAULT_API_URL).replace(/\/$/, "");
    this.token = token;
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const url = path.startsWith("/api/v1")
      ? `${this.baseUrl}${path}`
      : `${this.baseUrl}/api/v1${path}`;

    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.token}`,
      Accept: "application/json",
    };

    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
    }

    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch (err) {
      throw new Error(
        `Cannot reach SolidTime at ${this.baseUrl}. Check the SOLIDTIME_API_URL setting. (${err})`
      );
    }

    if (response.status === 204) {
      return undefined as T;
    }

    let responseBody: unknown;
    try {
      responseBody = await response.json();
    } catch {
      responseBody = await response.text().catch(() => "");
    }

    if (!response.ok) {
      throw new SolidTimeApiError(response.status, responseBody);
    }

    return responseBody as T;
  }

  get<T>(path: string): Promise<T> {
    return this.request<T>("GET", path);
  }

  async getOrNull<T>(path: string): Promise<T | null> {
    try {
      return await this.request<T>("GET", path);
    } catch (err) {
      if (err instanceof SolidTimeApiError && err.status === 404) {
        return null;
      }
      throw err;
    }
  }

  /**
   * Fetch every page of a page-based collection (the API returns 15 items per page).
   * `query` must not contain a `page` parameter.
   */
  async getAllPages<T>(path: string, query?: URLSearchParams): Promise<T[]> {
    const items: T[] = [];
    for (let page = 1; page <= PAGINATION.maxPages; page++) {
      const params = new URLSearchParams(query);
      params.set("page", String(page));
      const response = await this.request<PaginatedResponse<T>>(
        "GET",
        `${path}?${params.toString()}`
      );
      const data = response.data ?? [];
      items.push(...data);

      const lastPage = response.meta?.last_page;
      if (lastPage !== undefined ? page >= lastPage : data.length === 0) break;
    }
    return items;
  }

  post<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>("POST", path, body);
  }

  put<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>("PUT", path, body);
  }

  delete<T>(path: string): Promise<T> {
    return this.request<T>("DELETE", path);
  }
}
