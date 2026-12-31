import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, apiUrl } from './client';

afterEach(() => vi.unstubAllGlobals());

describe('REST 클라이언트 (docs/guide/web-api.md 1장)', () => {
  it('배열 쿼리는 같은 이름을 반복하고, 빈 값은 뺀다', () => {
    expect(
      apiUrl(
        '/api/v1/alarms',
        { status: ['ACTIVE', 'ACKED'], size: 500, robotCode: undefined, type: null },
        'http://localhost:18080',
      ),
    ).toBe('http://localhost:18080/api/v1/alarms?status=ACTIVE&status=ACKED&size=500');
    expect(apiUrl('/api/v1/health', {}, '')).toBe('/api/v1/health');
  });

  it('실패 응답은 Problem Details를 읽어 ApiError로 던진다', async () => {
    const problem = {
      type: 'about:blank',
      title: 'Conflict',
      status: 409,
      detail: '이미 확인된 알람',
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(problem), { status: 409 })),
    );
    const error = await api.post('/api/v1/alarms/1/ack').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, problem, message: '이미 확인된 알람' });
  });

  it('본문이 JSON이 아니어도 상태 코드로 알리고, 성공이면 JSON을 돌려준다', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response('<html>', { status: 502 }))
        .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 })),
    );
    await expect(api.get('/x')).rejects.toMatchObject({ status: 502, message: 'HTTP 502' });
    await expect(api.get('/x')).resolves.toEqual({ ok: true });
  });
});
