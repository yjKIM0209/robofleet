import { describe, expect, it } from 'vitest';
import { uuidV4 } from './uuid';

describe('uuidV4', () => {
  it('버전 4 · RFC 4122 형식이고 매번 다르다', () => {
    const a = uuidV4();
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(uuidV4()).not.toBe(a);
  });

  it('randomUUID가 없는 환경(http://IP)에서도 getRandomValues만으로 만든다', () => {
    const zeros = { getRandomValues: <T extends ArrayBufferView | null>(a: T) => a };
    expect(uuidV4(zeros as Pick<Crypto, 'getRandomValues'>)).toBe(
      '00000000-0000-4000-8000-000000000000',
    );
  });
});
