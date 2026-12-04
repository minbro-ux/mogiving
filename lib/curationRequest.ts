import { parseLinkInput } from "./crawl";
import { unescapeSurrogates } from "./unicodeText";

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

/** 🙋 (U+1F64B). 빌드 도구가 문자열 속 이모지를 깨뜨리지 않도록 코드 포인트로 만든다 */
export const CURATION_ALERT_TITLE = `${String.fromCodePoint(0x1f64b)} 새 큐레이션 상품 요청`;
const TITLE_TEXT = "새 큐레이션 상품 요청";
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

/** 텔레그램 메시지 엔티티 (URL 자동 링크·텍스트 링크). offset·length는 UTF-16 기준이라 JS 문자열과 같다 */
export type TelegramEntity = { type?: string; offset?: number; length?: number; url?: string };

const validUrl = (raw: string) => {
  const parsed = parseCurationRequest({ url: raw });
  return parsed.ok ? parsed.value.url : null;
};

/**
 * 버튼이 달린 알림 본문 → 요청 ID·URL. URL을 찾지 못하면 null.
 * - 첫 줄이 "\uD83D\uDE4B …"처럼 깨져 보내진 예전 알림도 읽는다 (이스케이프를 되돌린 뒤, 제목 글자만 확인)
 * - URL은 "요청 상품 URL:" 줄 → 메시지 URL 엔티티 → 본문의 첫 https:// 순서로 찾는다
 * - 요청 ID 줄이 없거나 형식이 다르면 id는 null (리스너는 버튼의 ID와 맞지 않아도 URL로 처리한다)
 */
export function parseCurationAlert(text: unknown, entities?: unknown): { id: string | null; url: string } | null {
  if (typeof text !== "string") return null;
  const raw = text;
  const t = unescapeSurrogates(text);
  const lines = t.split("\n").map((l) => l.trim());
  if (!lines[0]?.endsWith(TITLE_TEXT)) return null;
  const pick = (label: string) => lines.find((l) => l.startsWith(label))?.slice(label.length).trim() ?? "";

  const idLine = pick(ID_LABEL);
  const id = CURATION_REQUEST_ID_RE.test(idLine) ? idLine : null;

  let url = validUrl(pick(URL_LABEL));
  if (!url && Array.isArray(entities)) {
    for (const e of entities as TelegramEntity[]) {
      // 엔티티 위치는 텔레그램이 받은 원래 글자 기준
      const candidate = e?.type === "text_link" ? e.url ?? "" : e?.type === "url" && typeof e.offset === "number" && typeof e.length === "number" ? raw.slice(e.offset, e.offset + e.length) : "";
      url = candidate ? validUrl(candidate) : null;
      if (url) break;
    }
  }
  if (!url) {
    const m = /https?:\/\/[^\s]+/i.exec(t);
    url = m ? validUrl(m[0]) : null;
  }
  return url ? { id, url } : null;
}
