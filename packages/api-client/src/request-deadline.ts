export interface RequestDeadlines {
  readMs: number;
  writeMs: number;
  longMs: number;
}

export const DEFAULT_REQUEST_DEADLINES: RequestDeadlines = {
  readMs: 15_000,
  writeMs: 30_000,
  longMs: 120_000,
};

const TIMEOUT_ERROR_NAME = 'TimeoutError';

const LONG_RUNNING_PATHS: readonly RegExp[] = [
  /-imports(?::validate)?$/,
  /:import$/,
  /-batches(?::validate)?$/,
  /:(?:batch|retry-batch)$/,
  /-exports$/,
  /:auto-plan$/,
  /:finalize$/,
  /:fetch$/,
  /\/erp-link(?:\/receipts)?$/,
  /\/work-orders\/[^/]+:close$/,
];

const READ_METHODS: readonly string[] = ['GET', 'HEAD'];

const pathOf = (url: string): string => {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
};

const carriesFile = (request: Request): boolean =>
  (request.headers.get('Content-Type') ?? '').toLowerCase().startsWith('multipart/');

export const deadlineOf = (
  request: Request,
  deadlines: RequestDeadlines = DEFAULT_REQUEST_DEADLINES,
): number => {
  if (READ_METHODS.includes(request.method.toUpperCase())) return deadlines.readMs;
  if (carriesFile(request)) return deadlines.longMs;

  const path = pathOf(request.url);

  return LONG_RUNNING_PATHS.some((pattern) => pattern.test(path))
    ? deadlines.longMs
    : deadlines.writeMs;
};

export const isRequestTimeout = (cause: unknown): boolean =>
  typeof cause === 'object' &&
  cause !== null &&
  (cause as { name?: unknown }).name === TIMEOUT_ERROR_NAME;

const timeoutError = (limitMs: number): Error => {
  const message = `No response within ${String(limitMs)}ms`;

  if (typeof DOMException === 'function') return new DOMException(message, TIMEOUT_ERROR_NAME);

  const error = new Error(message);
  error.name = TIMEOUT_ERROR_NAME;
  return error;
};

export const withDeadline =
  (
    inner: (request: Request) => Promise<Response>,
    deadlines: RequestDeadlines = DEFAULT_REQUEST_DEADLINES,
  ) =>
  async (input: Request): Promise<Response> => {
    const limitMs = deadlineOf(input, deadlines);
    const expired = timeoutError(limitMs);
    const controller = new AbortController();
    const caller = input.signal;
    const relayCallerAbort = (): void => {
      controller.abort(caller.reason);
    };

    if (caller.aborted) relayCallerAbort();
    else caller.addEventListener('abort', relayCallerAbort, { once: true });

    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort(expired);
    }, limitMs);

    try {
      return await inner(new Request(input, { signal: controller.signal }));
    } catch (cause) {
      throw timedOut ? expired : cause;
    } finally {
      clearTimeout(timer);
    }
  };
