/**
 * Errors of the API and their RFC 9457 (problem+json) representation.
 *
 * Services throw `HttpProblem` subclasses; the error handler registered in `app.ts`
 * turns them into `application/problem+json` responses. Unexpected errors become a
 * generic 500 whose detail never exposes internals (stack, SQL, connection data).
 */
export const PROBLEM_CONTENT_TYPE = "application/problem+json";

export interface ProblemFieldError {
  /** Part of the request: `params`, `querystring`, `body` or `headers`. */
  in: string;
  /** JSON Pointer inside that part (empty for the part itself). */
  path: string;
  message: string;
}

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance?: string;
  errors?: ProblemFieldError[];
}

const TITLES: Readonly<Record<number, string>> = {
  400: "Bad Request",
  404: "Not Found",
  405: "Method Not Allowed",
  406: "Not Acceptable",
  409: "Conflict",
  413: "Content Too Large",
  415: "Unsupported Media Type",
  429: "Too Many Requests",
  500: "Internal Server Error",
  503: "Service Unavailable",
};

export function titleFor(status: number): string {
  return TITLES[status] ?? (status >= 500 ? "Internal Server Error" : "Bad Request");
}

/** Builds a problem document; `about:blank` means the title is the HTTP status phrase. */
export function problem(status: number, detail?: string, extra: Partial<ProblemDetails> = {}): ProblemDetails {
  return {
    type: "about:blank",
    title: titleFor(status),
    status,
    ...(detail === undefined ? {} : { detail }),
    ...extra,
  };
}

export class HttpProblem extends Error {
  constructor(
    readonly status: number,
    readonly detail: string,
  ) {
    super(detail);
    this.name = "HttpProblem";
  }
}

export class NotFoundError extends HttpProblem {
  constructor(detail: string) {
    super(404, detail);
    this.name = "NotFoundError";
  }
}

export class ConflictError extends HttpProblem {
  constructor(detail: string) {
    super(409, detail);
    this.name = "ConflictError";
  }
}
