"use client";

import { AlertTriangle, Check, Copy, Landmark } from "lucide-react";
import { useState } from "react";
import { BANK, accountDigits, bankConfigured } from "@/lib/bank";
import { won } from "@/lib/format";
import { copyText } from "@/lib/share";
import { Eyebrow } from "./ui";

/**
 * 계좌송금 안내 (선물하기 2단계 · 수령인 차액 송금 공용)
 * ① 입금 계좌 + [계좌 복사] ② 송금할 금액 ③ 받는 분 통장 표시 코드 + [코드 복사] (핵심 강조 박스)
 */
export function TransferPanel({ amount, depositCode, onToast }: { amount: number; depositCode: string; onToast: (msg: string) => void }) {
  const [copied, setCopied] = useState<"account" | "code" | "amount" | null>(null);

  const copy = async (what: "account" | "code" | "amount", text: string, toast: string) => {
    const ok = await copyText(text);
    onToast(ok ? toast : "복사하지 못했어요. 길게 눌러 직접 복사해 주세요");
    if (ok) {
      setCopied(what);
      setTimeout(() => setCopied((c) => (c === what ? null : c)), 1500);
    }
  };

  return (
    <div className="mt-2 space-y-3">
      {/* ① 입금 계좌 */}
      <section className="rounded-2xl border border-line bg-white p-4">
        <Eyebrow>01 · Account</Eyebrow>
        {bankConfigured() ? (
          <div className="mt-2 flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-grey-100 text-ink">
              <Landmark size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-grey-600">
                {BANK.name}
                {BANK.holder && <span className="text-grey-400"> · 예금주 {BANK.holder}</span>}
              </p>
              <p className="mt-0.5 break-all font-display text-[19px] font-extrabold tracking-[0.01em] text-ink">{BANK.account}</p>
            </div>
            <CopyChip done={copied === "account"} onClick={() => copy("account", accountDigits() || BANK.account, `${BANK.name} 계좌번호를 복사했어요`)}>
              계좌 복사
            </CopyChip>
          </div>
        ) : (
          <p className="mt-2 flex items-center gap-1.5 text-[14px] font-semibold text-coral">
            <AlertTriangle size={15} /> 입금 계좌가 아직 준비되지 않았어요. 고객센터로 문의해 주세요
          </p>
        )}
      </section>

      {/* ② 송금할 금액 */}
      <section className="flex items-center justify-between rounded-2xl border border-line bg-white p-4">
        <div>
          <Eyebrow>02 · Amount</Eyebrow>
          <p className="mt-1 font-display text-[30px] font-black leading-none tracking-[-0.03em] text-ink">{won(amount)}</p>
        </div>
        <CopyChip done={copied === "amount"} onClick={() => copy("amount", String(amount), "송금할 금액을 복사했어요")}>
          금액 복사
        </CopyChip>
      </section>

      {/* ③ 받는 분 통장 표시 코드 — 핵심 강조 */}
      <section className="relative overflow-hidden rounded-2xl bg-ink p-4 text-white">
        <span className="absolute -right-2 -top-2 rotate-12 rounded-md bg-coral px-2 py-1 font-display text-[10px] font-black tracking-[0.08em] text-white">MUST</span>
        <p className="eyebrow text-[11px] text-white/60">03 · 받는 분 통장 표시</p>
        <div className="mt-2.5 flex items-center gap-3">
          <p className="flex-1 rounded-xl bg-point px-4 py-3 text-center font-display text-[30px] font-black leading-none tracking-[0.02em] text-on-point" aria-label={`입금 코드 ${depositCode}`}>
            {depositCode}
          </p>
          <CopyChip dark done={copied === "code"} onClick={() => copy("code", depositCode, `입금 코드 ${depositCode}를 복사했어요`)}>
            코드 복사
          </CopyChip>
        </div>
        <p className="mt-3 text-[13px] font-medium leading-relaxed text-white/85">
          송금하실 때 <b className="text-point">&lsquo;받는 분에게 표시&rsquo;</b>에 위 코드를 꼭 붙여넣어 주세요! 그래야 다른 선물과 구분되어 조각과 롤링페이퍼가 정확히 반영됩니다.
        </p>
      </section>

      <ol className="space-y-1 rounded-2xl bg-canvas px-4 py-3 text-[12px] leading-relaxed text-grey-600">
        <li>1. [계좌 복사] → 은행·토스·카카오뱅크 앱에서 계좌 붙여넣기</li>
        <li>2. 금액 {won(amount)} 입력 → &lsquo;받는 분에게 표시&rsquo;에 코드 붙여넣기</li>
        <li>3. 송금을 마치면 아래 [송금 완료했어요]를 눌러 주세요</li>
      </ol>
    </div>
  );
}

function CopyChip({ children, onClick, done, dark = false }: { children: React.ReactNode; onClick: () => void; done: boolean; dark?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex h-10 shrink-0 items-center gap-1 rounded-xl px-3 text-[13px] font-bold transition active:scale-95 ${
        dark ? "bg-white text-ink" : done ? "bg-point text-on-point" : "bg-ink text-white"
      }`}
    >
      {done ? <Check size={14} strokeWidth={3} /> : <Copy size={14} />}
      {done ? "복사됨" : children}
    </button>
  );
}
