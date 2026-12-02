/** 공유 미리보기(OG)에 쓰는 사이트 기본 정보 */
export const SITE_NAME = "모기빙 (MOGIVING)";
export const DEFAULT_TITLE = "친구들과 함께 만드는 특별한 선물 | 모기빙";
export const DEFAULT_DESCRIPTION = "부담 없는 조각으로 마음을 보태어 진짜 원하는 선물을 전해보세요.";

/** 운영 정식 도메인. 공유·미리보기·운영 알림 링크는 모두 이 주소를 쓴다 */
export const PRODUCTION_ORIGIN = "https://mogiving.app";

/**
 * 카카오톡 등 외부 크롤러가 접근할 수 있는 절대 주소.
 * NEXT_PUBLIC_SITE_URL이 우선이고, 없으면 운영 배포는 정식 도메인, 미리보기 배포는 그 배포 주소, 로컬은 localhost
 */
export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_ENV === "production" ? PRODUCTION_ORIGIN : process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");

/**
 * 공유·초대 링크를 만들 기준 주소.
 * 배포 주소(NEXT_PUBLIC_SITE_URL)가 없거나 로컬에서 실행 중이면 현재 브라우저 주소(예: http://localhost:3000)를 써서 바로 열리게 한다
 */
export function linkOrigin() {
  if (typeof window === "undefined") return SITE_URL;
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname);
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  return configured && !local ? configured : window.location.origin;
}

/** 모기빙 기본 썸네일 (app/opengraph-image.tsx) */
export const DEFAULT_OG_IMAGE = "/opengraph-image";
