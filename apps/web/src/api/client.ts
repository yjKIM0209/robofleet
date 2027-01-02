/**
 * REST 클라이언트 (docs/guide/web-api.md 1장). 모든 REST 호출은 여기를 거칩니다 — 컴포넌트 · 훅에서 fetch를 직접 부르지 않습니다.
 * - 기본 주소는 `VITE_API_BASE`, 경로는 `/api/v1/...` 상대 경로로 씁니다.
 * - 기본 10초 제한. 호출부의 `signal`(TanStack Query가 넘김)로도 취소됩니다.
 * - 응답이 실패면 RFC 9457 Problem Details를 읽어 `ApiError`로 던집니다.
 * - 본문은 JSON(`body`), 명령의 Idempotency-Key 같은 요청별 헤더는 `headers`로 넘깁니다.
 * 인증 헤더 · 401 재시도는 로그인 기능과 함께 붙입니다.
 */

/** RFC 9457 Problem Details 중 화면이 쓰는 부분 */
export type Problem = {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
};

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly problem: Problem | null,
  ) {
    super(problem?.detail || problem?.title || `HTTP ${status}`);
    this.name = 'ApiError';
  }
}

export type QueryValue =
  string | number | boolean | readonly (string | number)[] | null | undefined;
export type Query = Record<string, QueryValue>;

export type RequestOptions = {
  query?: Query;
  /** JSON으로 보낼 본문 (Content-Type: application/json) */
  body?: unknown;
  /** 요청별 헤더 (예: Idempotency-Key) */
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** 기본 10초 */
  timeoutMs?: number;
};

export const DEFAULT_TIMEOUT_MS = 10_000;

const BASE = (import.meta.env.VITE_API_BASE ?? '').trim().replace(/\/+$/, '');

/** 기본 주소 + 경로 + 쿼리. 배열은 같은 이름을 반복합니다 (`status=ACTIVE&status=ACKED`, Spring 목록 파라미터 형식) */
export function apiUrl(path: string, query?: Query, base: string = BASE): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) {
    if (value === null || value === undefined) continue;
    if (Array.isArray(value)) for (const item of value) params.append(name, String(item));
    else params.append(name, String(value));
  }
  const search = params.toString();
  return `${base}${path}${search ? `?${search}` : ''}`;
}

async function request<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
  const timeout = AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  const headers: Record<string, string> = { Accept: 'application/json', ...options.headers };
  let body: string | undefined;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }
  const res = await fetch(apiUrl(path, options.query), { method, signal, headers, body });
  if (!res.ok) throw new ApiError(res.status, await readProblem(res));
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

async function readProblem(res: Response): Promise<Problem | null> {
  try {
    return (await res.json()) as Problem;
  } catch {
    return null; // 본문이 JSON이 아니면 상태 코드만으로 알림
  }
}

export const api = {
  get: <T>(path: string, options?: RequestOptions) => request<T>('GET', path, options),
  post: <T>(path: string, options?: RequestOptions) => request<T>('POST', path, options),
};
