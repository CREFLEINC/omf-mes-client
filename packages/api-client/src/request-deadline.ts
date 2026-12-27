export interface RequestDeadlines {
  readMs: number;
  writeMs: number;
  longMs: number;
}

// 서버는 문장 하나를 30초, 긴 작업을 120초에 끊는다. 그보다 짧게 잡으면 서버가 답할 요청을 먼저 끊는다.
export const DEFAULT_REQUEST_DEADLINES: RequestDeadlines = {
  readMs: 35_000,
  writeMs: 35_000,
  longMs: 130_000,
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
  /\/approval-requests\/[^/]+:(?:approve|reject)$/,
  /\/material-issue-release-settings\/plants\/[^/]+$/,
  /\/picking-orders\/[^/]+:complete$/,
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

const abortReasonOf = (signal: AbortSignal): Error =>
  signal.reason instanceof Error
    ? signal.reason
    : new DOMException('The operation was aborted.', 'AbortError');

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
    const caller = input.signal;
    if (caller.aborted) throw abortReasonOf(caller);

    const limitMs = deadlineOf(input, deadlines);
    const controller = new AbortController();
    let giveUp: (reason: unknown) => void = () => undefined;
    const gaveUp = new Promise<never>((_, reject) => {
      giveUp = reject;
    });
    const stop = (reason: unknown): void => {
      giveUp(reason);
      controller.abort(reason);
    };
    const timer = setTimeout(() => {
      stop(timeoutError(limitMs));
    }, limitMs);
    caller.addEventListener(
      'abort',
      () => {
        stop(abortReasonOf(caller));
      },
      { once: true },
    );

    try {
      return await Promise.race([inner(new Request(input, { signal: controller.signal })), gaveUp]);
    } finally {
      clearTimeout(timer);
    }
  };
