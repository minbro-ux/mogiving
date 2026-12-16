import { getShareForOps, type VoucherRequest } from "./shareStore";
import { deliveryRequestedMessage, depositSubmittedMessage, giftCompletedMessage, giftCreatedMessage, sendTelegramAlert, voucherRequestedMessage } from "./telegram";
import type { SharePayload } from "./share";
import { PRODUCTION_ORIGIN } from "./site";
import type { ShippingAddress } from "./types";

/**
 * 운영 이벤트를 텔레그램으로 보고한다 — 서버 전용.
 * 어떤 오류도 밖으로 던지지 않으므로 결제·선물 처리 흐름 안에서 그대로 await해도 된다.
 */

async function safely(what: string, fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (e) {
    console.error(`[opsAlerts] ${what} 알림 준비 실패`, { error: e instanceof Error ? e.message : String(e) });
  }
}

/** 🎉 선물 100% 완성 (친구들의 송금으로 완성 또는 수령인 차액 송금) */
export const alertGiftCompleted = (shareId: string, topupAmount?: number) =>
  safely("선물 완성", async () => {
    const ops = await getShareForOps(shareId);
    if (!ops) return;
    const p = ops.payload;
    await sendTelegramAlert(
      giftCompletedMessage({ shareId, productName: p.p.name, option: p.p.opt, productUrl: p.x?.u, total: p.x?.a ?? p.x?.g ?? 0, topupAmount, shipping: ops.shipping }),
    );
  });

/** 📦 완성된 선물의 배송지 접수 (발주에 필요한 배송지가 확정된 시점) */
export const alertDeliveryRequested = (shareId: string, shipping: ShippingAddress) =>
  safely("배송지 접수", async () => {
    const ops = await getShareForOps(shareId);
    if (!ops) return;
    const p = ops.payload;
    await sendTelegramAlert(deliveryRequestedMessage({ shareId, productName: p.p.name, option: p.p.opt, productUrl: p.x?.u, total: p.x?.a ?? p.x?.g ?? 0, shipping }));
  });

/** 🎁 모바일 상품권 전환 신청 */
export const alertVoucherRequested = (shareId: string, productName: string, r: VoucherRequest, feePercent?: number) =>
  safely("모바일 상품권 전환", () =>
    sendTelegramAlert(voucherRequestedMessage({ shareId, productName, name: r.name, phone: r.phone, amount: r.amount, collected: r.collected, voucherType: r.type, feePercent })),
  );

/** 🎁 새 위시리스트 생성. 목표 금액·마감일은 서버가 저장한 값으로 보고한다 */
export const alertGiftCreated = (shareId: string) =>
  safely("신규 공동 선물", async () => {
    const ops = await getShareForOps(shareId);
    if (!ops) return;
    const p: SharePayload = ops.payload;
    await sendTelegramAlert(giftCreatedMessage({ shareId, ownerName: p.o, productName: p.p.name, goal: p.x?.g ?? p.p.price, deadline: p.d, productUrl: p.x?.u, feeFree: p.x?.f === 0 }));
  });

/** 💸 송금 완료 신고 (입금 코드·선물 제목·보낸 사람·금액) */
export const alertDepositSubmitted = (a: Parameters<typeof depositSubmittedMessage>[0]) => safely("송금 완료", () => sendTelegramAlert(depositSubmittedMessage(a)));

/** 🔑 다른 기기에서 연락처 확인으로 받는 사람 화면이 열림 (상품권 신청이 이어지면 받는 번호가 본인인지 확인용) */
export const alertOwnerClaimed = (shareId: string, productName: string) =>
  safely("받는 사람 확인", () =>
    sendTelegramAlert(
      [`${String.fromCodePoint(0x1f511)} 다른 기기에서 받는 사람 화면 열림 (연락처 확인)`, `선물: ${productName}`, `링크: ${PRODUCTION_ORIGIN}/f/${shareId}`].join("\n"),
    ),
  );
