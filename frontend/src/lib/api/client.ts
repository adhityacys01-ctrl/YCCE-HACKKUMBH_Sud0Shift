export interface ApiErrorInit {
  message: string;
  status: number | null;
  code: string;
  retryable: boolean;
  isNetworkError: boolean;
  isTimeout: boolean;
  details?: unknown;
}

export class ApiError extends Error {
  public readonly status: number | null;
  public readonly code: string;
  public readonly retryable: boolean;
  public readonly isNetworkError: boolean;
  public readonly isTimeout: boolean;
  public readonly details?: unknown;

  constructor(init: ApiErrorInit) {
    super(init.message);
    this.name = "ApiError";
    this.status = init.status;
    this.code = init.code;
    this.retryable = init.retryable;
    this.isNetworkError = init.isNetworkError;
    this.isTimeout = init.isTimeout;
    this.details = init.details;
  }
}

export type QueryParamValue = string | number | boolean | null | undefined;
export type QueryParams = Record<string, QueryParamValue>;

export interface ApiClientConfig {
  baseUrl?: string;
  defaultTimeoutMs?: number;
  maxGetRetries?: number;
  retryBaseDelayMs?: number;
}

export interface RequestOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  query?: QueryParams;
  headers?: Record<string, string>;
}

const DEFAULT_API_BASE_URL = "http://localhost:8000";
const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_GET_RETRIES = 2;
const DEFAULT_RETRY_BASE_DELAY_MS = 300;

function trimTrailingSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

function stableSerializeValue(value: unknown): string {
  if (value === null || value === undefined) {
    return String(value);
  }
  if (typeof FormData !== "undefined" && value instanceof FormData) {
    const entries: Array<[string, string]> = [];
    value.forEach((entryValue, key) => {
      if (typeof File !== "undefined" && entryValue instanceof File) {
        entries.push([
          key,
          `file:${entryValue.name}:${entryValue.size}:${entryValue.lastModified}`,
        ]);
      } else {
        entries.push([key, String(entryValue)]);
      }
    });
    entries.sort(([a], [b]) => a.localeCompare(b));
    return `formdata:${JSON.stringify(entries)}`;
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableSerializeValue(item)).join(",")}]`;
  }
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    const pairs = keys.map(
      (key) => `${JSON.stringify(key)}:${stableSerializeValue(record[key])}`,
    );
    return `{${pairs.join(",")}}`;
  }
  return JSON.stringify(value);
}

function buildUrl(baseUrl: string, path: string, query?: QueryParams): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = new URL(`${baseUrl}${normalizedPath}`);

  if (query) {
    const sortedKeys = Object.keys(query).sort();
    for (const key of sortedKeys) {
      const value = query[key];
      if (value !== undefined && value !== null) {
        url.searchParams.set(key, String(value));
      }
    }
  }

  return url.toString();
}

function waitWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(
      new ApiError({
        message: "Request was cancelled",
        status: null,
        code: "ABORTED",
        retryable: false,
        isNetworkError: false,
        isTimeout: false,
      }),
    );
  }

  return new Promise<void>((resolve, reject) => {
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(
        new ApiError({
          message: "Request was cancelled",
          status: null,
          code: "ABORTED",
          retryable: false,
          isNetworkError: false,
          isTimeout: false,
        }),
      );
    };

    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);

    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function composeAbortSignal(
  timeoutMs: number,
  externalSignal?: AbortSignal,
): {
  signal: AbortSignal;
  didTimeout: () => boolean;
  cleanup: () => void;
} {
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = (): void => {
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  const timeoutHandle = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error(`Request timed out after ${timeoutMs}ms`));
  }, timeoutMs);

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      clearTimeout(timeoutHandle);
      externalSignal?.removeEventListener("abort", onExternalAbort);
    },
  };
}

function extractErrorFields(payload: unknown): {
  message?: string;
  code?: string;
  retryable?: boolean;
  details?: unknown;
} {
  if (typeof payload !== "object" || payload === null) {
    return {};
  }
  const record = payload as Record<string, unknown>;
  const message =
    typeof record.message === "string"
      ? record.message
      : typeof record.detail === "string"
        ? record.detail
        : undefined;
  const code = typeof record.code === "string" ? record.code : undefined;
  const retryable =
    typeof record.retryable === "boolean" ? record.retryable : undefined;
  const details =
    record.details !== undefined
      ? record.details
      : record.detail !== undefined && typeof record.detail !== "string"
        ? record.detail
        : undefined;

  return { message, code, retryable, details };
}

function isRetryableGetError(error: ApiError): boolean {
  if (error.isNetworkError || error.isTimeout) {
    return true;
  }
  return error.status !== null && error.status >= 500;
}

export class ApiClient {
  public readonly baseUrl: string;
  public readonly defaultTimeoutMs: number;
  public readonly maxGetRetries: number;
  public readonly retryBaseDelayMs: number;
  private readonly inFlightMutations = new Map<string, Promise<unknown>>();

  constructor(config: ApiClientConfig = {}) {
    const envBaseUrl =
      typeof process !== "undefined"
        ? process.env.NEXT_PUBLIC_API_BASE_URL
        : undefined;
    this.baseUrl = trimTrailingSlash(
      config.baseUrl ?? envBaseUrl ?? DEFAULT_API_BASE_URL,
    );
    this.defaultTimeoutMs = config.defaultTimeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.maxGetRetries = config.maxGetRetries ?? DEFAULT_MAX_GET_RETRIES;
    this.retryBaseDelayMs =
      config.retryBaseDelayMs ?? DEFAULT_RETRY_BASE_DELAY_MS;
  }

  public getInFlightMutationCount(): number {
    return this.inFlightMutations.size;
  }

  public async get<T>(path: string, options: RequestOptions = {}): Promise<T> {
    return this.retryGet<T>(
      () => this.executeRequest<T>("GET", path, undefined, options),
      options.signal,
    );
  }

  public async post<TResponse, TBody = unknown>(
    path: string,
    body?: TBody,
    options: RequestOptions = {},
  ): Promise<TResponse> {
    const dedupKey = `POST:${path}:${stableSerializeValue(body ?? null)}`;
    const existing = this.inFlightMutations.get(dedupKey);
    if (existing) {
      return existing as Promise<TResponse>;
    }

    const requestPromise = this.executeRequest<TResponse>(
      "POST",
      path,
      body,
      options,
    ).finally(() => {
      this.inFlightMutations.delete(dedupKey);
    });

    this.inFlightMutations.set(dedupKey, requestPromise);
    return requestPromise;
  }

  private async retryGet<T>(
    operation: () => Promise<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    let lastError: ApiError | null = null;

    for (let attempt = 0; attempt <= this.maxGetRetries; attempt += 1) {
      if (signal?.aborted) {
        throw new ApiError({
          message: "Request was cancelled",
          status: null,
          code: "ABORTED",
          retryable: false,
          isNetworkError: false,
          isTimeout: false,
        });
      }

      try {
        return await operation();
      } catch (error) {
        const apiError =
          error instanceof ApiError
            ? error
            : new ApiError({
                message:
                  error instanceof Error ? error.message : "Unknown API error",
                status: null,
                code: "UNKNOWN_ERROR",
                retryable: false,
                isNetworkError: false,
                isTimeout: false,
                details: error,
              });

        lastError = apiError;

        const canRetry =
          attempt < this.maxGetRetries &&
          !signal?.aborted &&
          isRetryableGetError(apiError);

        if (!canRetry) {
          throw apiError;
        }

        const delayMs = this.retryBaseDelayMs * 2 ** attempt;
        await waitWithSignal(delayMs, signal);
      }
    }

    throw (
      lastError ??
      new ApiError({
        message: "GET request failed after retries",
        status: null,
        code: "GET_RETRY_EXHAUSTED",
        retryable: true,
        isNetworkError: true,
        isTimeout: false,
      })
    );
  }

  private async executeRequest<T>(
    method: "GET" | "POST",
    path: string,
    body: unknown,
    options: RequestOptions,
  ): Promise<T> {
    if (options.signal?.aborted) {
      throw new ApiError({
        message: "Request was cancelled",
        status: null,
        code: "ABORTED",
        retryable: false,
        isNetworkError: false,
        isTimeout: false,
      });
    }

    const url = buildUrl(this.baseUrl, path, options.query);
    const timeoutMs = options.timeoutMs ?? this.defaultTimeoutMs;
    const { signal, didTimeout, cleanup } = composeAbortSignal(
      timeoutMs,
      options.signal,
    );

    const headers: Record<string, string> = {
      Accept: "application/json",
      ...options.headers,
    };

    let requestBody: BodyInit | undefined;
    if (body !== undefined) {
      if (typeof FormData !== "undefined" && body instanceof FormData) {
        requestBody = body;
      } else {
        headers["Content-Type"] = headers["Content-Type"] ?? "application/json";
        requestBody = JSON.stringify(body);
      }
    }

    try {
      const response = await fetch(url, {
        method,
        headers,
        body: requestBody,
        signal,
      });

      const contentType = response.headers.get("content-type") ?? "";
      const isJson = contentType.includes("application/json");
      const rawText = await response.text();

      let parsedPayload: unknown = null;
      if (rawText.length > 0) {
        if (isJson) {
          try {
            parsedPayload = JSON.parse(rawText) as unknown;
          } catch {
            throw new ApiError({
              message: `Invalid JSON response from ${method} ${path}`,
              status: response.status,
              code: "INVALID_JSON",
              retryable: response.status >= 500,
              isNetworkError: false,
              isTimeout: false,
              details: rawText.slice(0, 500),
            });
          }
        } else {
          parsedPayload = rawText;
        }
      }

      if (!response.ok) {
        const extracted = extractErrorFields(parsedPayload);
        const isServerError = response.status >= 500;
        throw new ApiError({
          message:
            extracted.message ??
            `HTTP ${response.status} ${response.statusText} on ${method} ${path}`,
          status: response.status,
          code: extracted.code ?? `HTTP_${response.status}`,
          retryable:
            extracted.retryable ?? (isServerError || response.status === 429),
          isNetworkError: false,
          isTimeout: false,
          details: extracted.details ?? parsedPayload,
        });
      }

      return parsedPayload as T;
    } catch (error) {
      if (error instanceof ApiError) {
        throw error;
      }

      if (didTimeout()) {
        throw new ApiError({
          message: `Request timed out after ${timeoutMs}ms on ${method} ${path}`,
          status: null,
          code: "TIMEOUT",
          retryable: method === "GET",
          isNetworkError: false,
          isTimeout: true,
        });
      }

      if (options.signal?.aborted) {
        throw new ApiError({
          message: "Request was cancelled",
          status: null,
          code: "ABORTED",
          retryable: false,
          isNetworkError: false,
          isTimeout: false,
        });
      }

      throw new ApiError({
        message:
          error instanceof Error
            ? `Network error on ${method} ${path}: ${error.message}`
            : `Network error on ${method} ${path}`,
        status: null,
        code: "NETWORK_ERROR",
        retryable: method === "GET",
        isNetworkError: true,
        isTimeout: false,
        details: error,
      });
    } finally {
      cleanup();
    }
  }
}

export const apiClient = new ApiClient();
