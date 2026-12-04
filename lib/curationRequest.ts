import { parseLinkInput } from "./crawl";

/** 큐레이션 요청 입력 한도 */
export const CURATION_URL_MAX = 1_000;
export const CURATION_CONTACT_MAX = 50;

export type CurationRequest = { url: string; contact: string };
export type CurationRequestError = "bad_url" | "bad_contact";

/**
 * 메인 하단 [큐레이션 요청하기] 입력 검사 (화면과 /api/curation-request가 같이 쓴다).
 * 상품 주소만 넣어도, 쇼핑몰 앱의 공유 글을 통째로 붙여넣어도 링크만 뽑는다.
 * 알림 받을 곳(인스타 아이디·연락처)은 선택이라 비어 있어도 된다
 */
export function parseCurationRequest(input: { url?: unknown; contact?: unknown }): { ok: true; value: CurationRequest } | { ok: false; error: CurationRequestError } {
  const raw = typeof input.url === "string" ? input.url.trim() : "";
  if (!raw || raw.length > CURATION_URL_MAX) return { ok: false, error: "bad_url" };
  const link = parseLinkInput(raw);
  if (!link || !/^https?:$/.test(new URL(link.url).protocol)) return { ok: false, error: "bad_url" };

  const contact = input.contact === undefined || input.contact === null ? "" : typeof input.contact === "string" ? input.contact.replace(/\s+/g, " ").trim() : null;
  if (contact === null || contact.length > CURATION_CONTACT_MAX) return { ok: false, error: "bad_contact" };
  return { ok: true, value: { url: link.url, contact } };
}
