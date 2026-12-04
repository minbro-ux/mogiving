/**
 * "🙋"처럼 글자 그대로 남은 UTF-16 이스케이프(서로게이트 쌍)를 실제 문자(🙋)로 되돌린다.
 *
 * 2026-12-05 운영 빌드에서 서버 코드의 이모지(기본 다국어 평면 밖 문자) 문자열이 이스케이프 글자 그대로
 * 텔레그램에 나가, 리스너가 알림 첫 줄을 알아보지 못했다. 발송 직전(lib/telegram.ts)과 읽을 때(parseCurationAlert)
 * 모두 이 함수를 거친다. 정규식은 ASCII만 써서 같은 문제가 생기지 않는다
 */
export const unescapeSurrogates = (s: string) =>
  s.replace(/\\u(d[89ab][0-9a-f]{2})\\u(d[c-f][0-9a-f]{2})/gi, (_, hi: string, lo: string) => String.fromCharCode(parseInt(hi, 16), parseInt(lo, 16)));
