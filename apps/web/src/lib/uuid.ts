/**
 * UUID v4 문자열 (명령의 Idempotency-Key 등). `crypto.randomUUID`는 https · localhost에서만 있어서,
 * 같은 사내망의 다른 PC가 http://<IP>로 개발 서버를 열 때를 위해 `crypto.getRandomValues`로 직접 만듭니다.
 */
export function uuidV4(cryptoApi: Pick<Crypto, 'getRandomValues'> = crypto): string {
  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40; // 버전 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // RFC 4122 변형
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
