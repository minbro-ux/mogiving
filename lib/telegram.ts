import { curationAlertText, curationCallbackData } from "./curationRequest";
import { gs25PiecesText, splitVoucher, voucherSplitShort } from "./voucherSplit";
import { won } from "./format";
import { unescapeSurrogates } from "./unicodeText";
import { PRODUCTION_ORIGIN } from "./site";
import type { ShippingAddress } from "./types";

/**
 * 텔레그램 운영 알림 — 서버 전용.
 * TELEGRAM_BOT_TOKEN·TELEGRAM_CHAT_ID가 없거나 발송에 실패해도 예외를 던지지 않는다 (결제·선물 처리에 영향 없음).
 * 서버리스 함수는 응답 뒤 작업이 끊길 수 있어 호출하는 쪽에서 await하되, 시간 제한으로 오래 붙잡지 않는다.
 */

const TIMEOUT_MS = 4_000;
/** 텔레그램 메시지 최대 길이 4096자 */
const MAX_LENGTH = 4_000;

/** 메시지 아래 인라인 버튼 (Bot API reply_markup.inline_keyboard) */
export type InlineKeyboard = { text: string; callback_data: string }[][];

export async function sendTelegramAlert(text: string, opts: { inlineKeyboard?: InlineKeyboard } = {}): Promise<boolean> {
  try {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_CHAT_ID;
    if (!token || !chatId) {
      console.warn("[telegram] TELEGRAM_BOT_TOKEN 또는 TELEGRAM_CHAT_ID가 없어 알림을 보내지 않았습니다");
      return false;
    }
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        // 운영 빌드에서 이모지가 "\uD83D\uDE4B" 글자로 깨져 나가지 않게 실제 문자로 되돌린다
        text: unescapeSurrogates(text).slice(0, MAX_LENGTH),
        disable_web_page_preview: true,
        ...(opts.inlineKeyboard ? { reply_markup: { inline_keyboard: opts.inlineKeyboard } } : {}),
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      // 응답 본문에는 토큰이 없지만 요청 주소에는 있으므로 주소는 남기지 않는다
      console.error("[telegram] 알림 발송 실패", { status: res.status, body: (await res.text().catch(() => "")).slice(0, 300) });
      return false;
    }
    return true;
  } catch (e) {
    console.error("[telegram] 알림 발송 오류", { error: e instanceof Error ? e.name : String(e) });
    return false;
  }
}

/* ------------------------------ 메시지 형식 ------------------------------ */

/**
 * 운영자가 텔레그램에서 바로 눌러 여는 주소. 텔레그램 알림은 운영 배포에서만 나가므로 항상 정식 도메인(https://mogiving.app)을 쓴다.
 * OPS_LINK_ORIGIN으로 바꿀 수 있다
 */
const opsUrl = (path: string) => {
  try {
    return new URL(path, process.env.OPS_LINK_ORIGIN || PRODUCTION_ORIGIN).toString();
  } catch {
    return new URL(path, PRODUCTION_ORIGIN).toString();
  }
};

const giftUrl = (shareId: string) => opsUrl(`/f/${shareId}`);
const adminUrl = () => opsUrl("/admin");

const shippingLines = (s: ShippingAddress | null | undefined) =>
  s
    ? [`수령인: ${s.name} / ${s.phone}`, `배송지: ${s.zonecode ? `(${s.zonecode}) ` : ""}${s.address} ${s.detail}`.trim(), ...(s.memo ? [`배송 메모: ${s.memo}`] : [])]
    : ["수령인 배송지: 미입력 (수령인이 입력하면 📦 배송지 접수 알림이 다시 와요)"];

export function giftCompletedMessage(a: {
  shareId: string;
  productName: string;
  option?: string;
  productUrl?: string;
  total: number;
  topupAmount?: number;
  shipping?: ShippingAddress | null;
}) {
  return [
    "[🎉 선물 100% 완성 / 실물 발주 요망]",
    `상품명: ${a.productName}${a.option ? ` (옵션: ${a.option})` : ""}`,
    `총 모인 금액: ${won(a.total)}${a.topupAmount ? ` (수령인 차액 송금 ${won(a.topupAmount)} 포함)` : ""}`,
    ...shippingLines(a.shipping),
    `원본 상품 링크: ${a.productUrl || "없음"}`,
    `선물 페이지: ${giftUrl(a.shareId)}`,
  ].join("\n");
}

export function deliveryRequestedMessage(a: { shareId: string; productName: string; option?: string; productUrl?: string; total: number; shipping: ShippingAddress }) {
  return [
    "[📦 배송지 접수 / 실물 발주 요망]",
    `상품명: ${a.productName}${a.option ? ` (옵션: ${a.option})` : ""}`,
    `총 모인 금액: ${won(a.total)}`,
    ...shippingLines(a.shipping),
    `원본 상품 링크: ${a.productUrl || "없음"}`,
    `선물 페이지: ${giftUrl(a.shareId)}`,
  ].join("\n");
}

export function voucherRequestedMessage(a: { shareId: string; productName: string; name: string; phone: string; amount: number; collected: number; voucherType: string; feePercent?: number }) {
  return [
    "[🎁 모바일 상품권 전환 신청]",
    `수령인: ${a.name} / ${a.phone}`,
    `전환 금액: ${won(a.amount)} (적립 금액 ${won(a.collected)}${a.feePercent === 0 ? ", 선착순 수수료 무료" : "에서 수수료 제외"}, 1,000원 단위 내림)`,
    `희망 상품권 종류: ${a.voucherType}`,
    `보낼 내역: ${voucherSplitShort(a.voucherType, a.amount)}${splitVoucher(a.amount).gs25 > 0 ? ` (GS25 ${gs25PiecesText(splitVoucher(a.amount).gs25)})` : ""}`,
    `원래 선물: ${a.productName}`,
    `선물 페이지: ${giftUrl(a.shareId)}`,
  ].join("\n");
}

/** 🎁 새 위시리스트(공동 선물 링크) 생성 */
export function giftCreatedMessage(a: { shareId: string; ownerName: string; productName: string; goal: number; deadline: number; productUrl?: string; feeFree?: boolean }) {
  const until = new Date(a.deadline).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
  return [
    "[🎁 새 위시리스트 생성]",
    `받는 사람: ${a.ownerName}`,
    `선물 상품: ${a.productName}`,
    `목표 금액: ${won(a.goal)}${a.feeFree ? " (선착순 수수료 무료)" : ""}`,
    `마감일: ${until} (KST)`,
    ...(a.productUrl ? [`원본 상품 링크: ${a.productUrl}`] : []),
    `바로 확인: ${giftUrl(a.shareId)}`,
  ].join("\n");
}


/** 💸 보낸 사람이 [송금 완료했어요]를 누름 → 통장 입금 내역에서 입금 코드로 찾아 확인 */
export function depositSubmittedMessage(a: { shareId: string; depositCode: string; title: string; productName: string; nickname: string; amount: number; kind: "gift" | "topup" }) {
  return [
    a.kind === "topup" ? "[💸 차액 송금 완료 / 입금 확인 요망]" : "[💸 송금 완료 / 입금 확인 요망]",
    `입금 코드(받는 분 통장 표시): ${a.depositCode}`,
    `선물: ${a.title} · ${a.productName}`,
    `보낸 사람: ${a.nickname}`,
    `금액: ${won(a.amount)}`,
    `입금 확인: ${adminUrl()}`,
    `선물 페이지: ${giftUrl(a.shareId)}`,
  ].join("\n");
}

export function giftReportedMessage(a: { shareId: string; reason: string; detail: string }) {
  return [
    "[🚨 부적절한 선물 신고 / 확인 요망]",
    `사유: ${a.reason}`,
    ...(a.detail ? [`내용: ${a.detail}`] : []),
    `선물 페이지: ${giftUrl(a.shareId)}`,
    "확인되면 선물을 중단하고 입금된 금액은 각 원송금자에게 돌려주세요 (약관 제11조의2).",
  ].join("\n");
}

/**
 * 메인 하단 [큐레이션 요청하기]: 유저가 올려 달라고 남긴 상품 링크 + [✅ 승인 및 등록] · [❌ 반려] 버튼.
 * 버튼은 운영자 PC의 리스너(npm run curation:bot)가 받아 처리한다
 */
export function curationRequestAlert(a: { id: string; url: string; contact: string }): { text: string; inlineKeyboard: InlineKeyboard } {
  return {
    text: curationAlertText(a),
    inlineKeyboard: [
      [
        { text: "✅ 승인 및 등록", callback_data: curationCallbackData("approve", a.id) },
        { text: "❌ 반려", callback_data: curationCallbackData("reject", a.id) },
      ],
    ],
  };
}
