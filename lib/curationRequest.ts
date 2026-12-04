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

/* ---------------- 텔레그램 승인 버튼 (API ↔ scripts/telegram-curation-bot.mjs 공용 형식) ---------------- */

/** 요청 ID: 소문자·숫자 10자 (callback_data 64바이트 한도 안) */
export const CURATION_REQUEST_ID_RE = /^[a-z0-9]{10}$/;
export const newCurationRequestId = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");
};

export const CURATION_ALERT_TITLE = "🙋 새 큐레이션 상품 요청";
const URL_LABEL = "요청 상품 URL: ";
const CONTACT_LABEL = "알림 받을 연락처: ";
const ID_LABEL = "요청 ID: ";

/** 운영자 텔레그램 알림 본문. 리스너는 이 본문에서 요청 ID·URL을 다시 읽는다 (parseCurationAlert) */
export function curationAlertText(a: { id: string; url: string; contact: string }) {
  return [CURATION_ALERT_TITLE, `${URL_LABEL}${a.url}`, `${CONTACT_LABEL}${a.contact || "입력 안 함"}`, `${ID_LABEL}${a.id}`].join("\n");
}

export type CurationAction = "approve" | "reject";
export const curationCallbackData = (action: CurationAction, id: string) => `${action}_curation:${id}`;

/** 버튼 callback_data → { action, id }. 형식이 다르면 null */
export function parseCurationCallback(data: unknown): { action: CurationAction; id: string } | null {
  const m = typeof data === "string" ? /^(approve|reject)_curation:([a-z0-9]{10})$/.exec(data) : null;
  return m ? { action: m[1] as CurationAction, id: m[2] } : null;
}

/**
 * 버튼이 달린 알림 본문 → 요청 ID·URL. 우리 봇이 보낸 형식이 아니거나 URL이 올바르지 않으면 null.
 * 리스너는 버튼의 ID와 본문의 ID가 같을 때만 처리한다 (다른 메시지의 버튼·조작된 값 차단)
 */
export function parseCurationAlert(text: unknown): { id: string; url: string } | null {
  if (typeof text !== "string") return null;
  const lines = text.split("\n").map((l) => l.trim());
  if (lines[0] !== CURATION_ALERT_TITLE) return null;
  const pick = (label: string) => lines.find((l) => l.startsWith(label))?.slice(label.length).trim() ?? "";
  const id = pick(ID_LABEL);
  if (!CURATION_REQUEST_ID_RE.test(id)) return null;
  const parsed = parseCurationRequest({ url: pick(URL_LABEL) });
  return parsed.ok ? { id, url: parsed.value.url } : null;
}
