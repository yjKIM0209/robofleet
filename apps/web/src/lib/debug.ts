/**
 * 개발용 표시(상태줄 등)를 보일지. 개발 서버에서는 항상, 배포 화면에서는 주소에 ?debug=1을 붙였을 때만 보입니다.
 */
export function isDebugView(search: string = window.location.search): boolean {
  return import.meta.env.DEV || new URLSearchParams(search).has('debug');
}
