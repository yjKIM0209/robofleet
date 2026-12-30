import type { components } from '@/api/generated/schema';

/**
 * REST · WebSocket 메시지 타입. `src/api/generated/schema.d.ts`(protocol/openapi-v1.yaml에서 `pnpm api:gen`으로 생성)를
 * 짧게 부르기 위한 별칭입니다. 응답 타입을 손으로 쓰지 않습니다 (docs/guide/web-api.md 1장).
 *
 * @example
 * type Alarm = Schemas['Alarm'];
 */
export type Schemas = components['schemas'];
