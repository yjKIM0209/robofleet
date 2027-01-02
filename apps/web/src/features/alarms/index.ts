/** 알람 기능 (화면설계서 M01-6 · M03). 다른 곳에서는 이 파일로만 가져다 씁니다 (docs/guide/web-react.md 1장) */
export { AlarmConsole, AlarmCountBadge } from './AlarmConsole';
export { AlarmMapOverlay } from './AlarmMapOverlay';
export { SeverityPill } from './AlarmCard';
export { useFleetSource, useNow, useOpenAlarms } from './hooks';
export { ALARM_TITLES, relativeTime, type Alarm } from './model';
