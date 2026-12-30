/**
 * 기본값용 고정 빈 값입니다. 컴포넌트에서 `?? []` · `= {}`처럼 인라인으로 만들면 렌더링마다 새 객체가 되어
 * memo · effect 의존성이 매번 바뀝니다 (docs/guide/web-react.md 3장).
 */
export const EMPTY_ARRAY: readonly never[] = Object.freeze([]);
export const EMPTY_OBJECT: Readonly<Record<string, never>> = Object.freeze({});
