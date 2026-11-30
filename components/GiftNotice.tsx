import Link from "next/link";
import { FEE_PERCENT } from "@/lib/fee";

/**
 * 선물하기 안내 (선물 상세·선물하기 화면 하단).
 * 수수료, 다 모였을 때·못 모였을 때 받는 방법, 송금 반영 방식을 결제(송금) 전에 짧게 알린다
 */
export function GiftNotice({ className = "" }: { className?: string }) {
  return (
    <aside aria-label="선물하기 안내" className={`rounded-2xl border border-line bg-white p-4 text-[13px] leading-relaxed text-grey-700 ${className}`}>
      <p className="eyebrow text-[11px] text-ink">Good to Know</p>
      <ul className="mt-2 space-y-1.5">
        <li className="flex gap-2">
          <span className="font-display text-[11px] font-black text-ink">01</span>
          <span>선물 총액에는 안전한 선물 전달을 위한 수수료 {FEE_PERCENT}%가 포함돼 있어요.</span>
        </li>
        <li className="flex gap-2">
          <span className="font-display text-[11px] font-black text-ink">02</span>
          <span>
            <b className="text-ink">100% 모이면</b> 실물 선물이 받는 사람에게 배송돼요.
          </span>
        </li>
        <li className="flex gap-2">
          <span className="font-display text-[11px] font-black text-ink">03</span>
          <span>
            <b className="text-ink">기간 안에 다 못 모이면</b> 받는 사람이 남은 금액을 보태 실물로 받거나, 모인 금액(수수료 제외)만큼 모바일 상품권으로 바꿔 받아요.
          </span>
        </li>
        <li className="flex gap-2">
          <span className="font-display text-[11px] font-black text-ink">04</span>
          <span>송금은 입금 확인 후 조각에 반영되고, 사용 전 7일 이내라면 전액 환불받을 수 있어요.</span>
        </li>
      </ul>
      <p className="mt-2.5 text-[12px] text-grey-500">
        자세한 내용은{" "}
        <Link href="/terms" className="underline underline-offset-2">
          이용약관
        </Link>{" "}
        ·{" "}
        <Link href="/terms#refund" className="underline underline-offset-2">
          환불 정책
        </Link>
        을 확인해 주세요.
      </p>
    </aside>
  );
}
