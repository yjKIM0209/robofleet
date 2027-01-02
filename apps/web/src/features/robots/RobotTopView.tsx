import { cssColor, TONE_COLORS } from '@/render/palette';
import { batteryTone, type FaultComponent } from './model';

type Props = {
  widthM: number;
  lengthM: number;
  battery: number;
  loaded: boolean;
  fault: FaultComponent | null;
  offline: boolean;
};

const W = 60; // 몸체 폭 (도식 단위, 0.6m)
const OX = 20; // 몸체 왼쪽 위
const OY = 26;

/**
 * 기체 탑뷰 도식 (화면설계서 M02-2, D-1): 실제 비율 몸체 · 전방 라이다 감지 범위 · 적재 칸 · 배터리 잔량 · 좌우 구동 바퀴 · 앞뒤 범퍼.
 * 장애 부위는 빨갛게 깜박이고(움직임 줄이기 설정이면 고정), 통신이 끊기면 전체를 회색으로 그립니다. 사진 · 3D는 쓰지 않습니다.
 */
export function RobotTopView({ widthM, lengthM, battery, loaded, fault, offline }: Props) {
  const h = Math.round((W * lengthM) / widthM); // 0.9m → 90
  const danger = cssColor(TONE_COLORS.danger);
  const batteryColor = offline
    ? cssColor(TONE_COLORS.unknown)
    : cssColor(TONE_COLORS[batteryTone(battery)]);
  const part = (id: FaultComponent) => (!offline && fault === id ? danger : undefined);
  const blink = 'motion-safe:animate-pulse';
  const level = Math.max(0, Math.min(100, battery)) / 100;
  const cx = OX + W / 2;

  return (
    <svg
      viewBox={`0 0 ${OX + W + 28} ${OY + h + 30}`}
      className={`h-auto w-24 shrink-0 ${offline ? 'opacity-50 grayscale' : ''}`}
      role="img"
      aria-label={`기체 도식 ${widthM}×${lengthM}m${fault ? ' · 장애 부위 표시' : ''}`}
    >
      {/* 전방 라이다 감지 범위 */}
      <path
        d={`M ${cx} ${OY + 8} L ${cx - 30} ${OY - 12} A 36 36 0 0 1 ${cx + 30} ${OY - 12} Z`}
        className={part('LIDAR') ? blink : undefined}
        fill={part('LIDAR') ?? 'var(--color-accent)'}
        fillOpacity={0.18}
      />
      <text x={cx} y={OY - 15} textAnchor="middle" className="fill-muted text-[7px]">
        전방
      </text>
      {/* 앞 · 뒤 범퍼 */}
      {[OY - 5, OY + h + 1].map((y) => (
        <rect
          key={y}
          x={OX + 2}
          y={y}
          width={W - 4}
          height={4}
          rx={2}
          className={part('BUMPER') ? blink : 'stroke-muted'}
          fill={part('BUMPER') ?? 'none'}
          stroke={part('BUMPER')}
          strokeWidth={1.2}
        />
      ))}
      {/* 몸체 */}
      <rect
        x={OX}
        y={OY}
        width={W}
        height={h}
        rx={8}
        className="fill-page stroke-muted"
        strokeWidth={1.5}
      />
      {/* 라이다 */}
      <circle
        cx={cx}
        cy={OY + 10}
        r={5}
        className={part('LIDAR') ? blink : 'stroke-muted'}
        fill="none"
        stroke={part('LIDAR')}
        strokeWidth={1.2}
      />
      {/* 좌 · 우 구동 바퀴 */}
      <rect
        x={OX - 6}
        y={OY + h / 2 - 10}
        width={6}
        height={20}
        rx={2}
        className={part('DRIVE_L') ? blink : 'stroke-muted'}
        fill={part('DRIVE_L') ?? 'none'}
        stroke={part('DRIVE_L')}
        strokeWidth={1.2}
      />
      <rect
        x={OX + W}
        y={OY + h / 2 - 10}
        width={6}
        height={20}
        rx={2}
        className={part('DRIVE_R') ? blink : 'stroke-muted'}
        fill={part('DRIVE_R') ?? 'none'}
        stroke={part('DRIVE_R')}
        strokeWidth={1.2}
      />
      {/* 적재 칸 */}
      <rect
        x={OX + 12}
        y={OY + 22}
        width={W - 24}
        height={h - 50}
        rx={3}
        className="stroke-accent"
        fill={loaded ? 'var(--color-accent)' : 'none'}
        fillOpacity={loaded ? 0.2 : 0}
        strokeWidth={1.2}
        strokeDasharray="3 2"
      />
      {loaded && (
        <text
          x={cx}
          y={OY + 22 + (h - 50) / 2 + 3}
          textAnchor="middle"
          className="fill-accent text-[8px]"
        >
          적재
        </text>
      )}
      {/* 배터리 */}
      <rect
        x={OX + 16}
        y={OY + h - 22}
        width={W - 32}
        height={12}
        rx={2}
        className={part('BATTERY') ? blink : 'stroke-muted'}
        fill="none"
        stroke={part('BATTERY')}
        strokeWidth={1.2}
      />
      <rect
        x={OX + 18}
        y={OY + h - 20}
        width={(W - 36) * level}
        height={8}
        rx={1}
        fill={part('BATTERY') ?? batteryColor}
      />
      {/* 치수 */}
      <line
        x1={OX}
        y1={OY + h + 14}
        x2={OX + W}
        y2={OY + h + 14}
        className="stroke-muted"
        strokeWidth={0.8}
      />
      <text x={cx} y={OY + h + 24} textAnchor="middle" className="fill-muted text-[7px]">
        {widthM}m
      </text>
      <line
        x1={OX + W + 14}
        y1={OY}
        x2={OX + W + 14}
        y2={OY + h}
        className="stroke-muted"
        strokeWidth={0.8}
      />
      <text
        x={OX + W + 22}
        y={OY + h / 2}
        textAnchor="middle"
        className="fill-muted text-[7px]"
        transform={`rotate(90 ${OX + W + 22} ${OY + h / 2})`}
      >
        {lengthM}m
      </text>
    </svg>
  );
}
