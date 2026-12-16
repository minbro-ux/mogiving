"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, Check, Clock, Copy, Link2, Lock, MessageCircle, Minus, Plus, Send } from "lucide-react";
import type { DepositPrepareResult, DepositTicket } from "@/lib/deposit";
import { FREE_FEE_SLOTS, INSTAGRAM_ID } from "@/lib/feePromo";
import { shortWon, won } from "@/lib/format";
import { pieceInfo, piecesAmount } from "@/lib/pieces";
import { MAX_GIFT_AMOUNT, amountProblem } from "@/lib/policy";
import { cheerPresets } from "@/lib/purpose";
import { copyText } from "@/lib/share";
import type { Funding } from "@/lib/types";
import { AgeConsent } from "./AgeConsent";
import { useFreeFeeSlots } from "./FundingForm";
import { GiftNotice } from "./GiftNotice";
import { TransferPanel } from "./TransferPanel";
import { BottomSheet, Button, PieceGrid, ProductThumb, Segmented, Spinner } from "./ui";

/* ------------------------------ 선물하기 (계좌송금) 시트 ------------------------------ */

const QUICK = [5000, 10000, 30000, 50000];
const PIECE_QUICK = [1, 2, 3, 5];

type Step = "form" | "issuing" | "transfer" | "submitting" | "done";
type Draft = { nickname: string; message: string; amount: number; pieces: number | null };

/**
 * 1단계: 조각/금액 + 닉네임 + 축하 메시지
 * 2단계: 고유 입금 코드 발급 → 계좌·금액·코드 원클릭 복사 → [송금 완료했어요]
 * 완료: 입금 확인 대기 안내 (운영자가 입금을 확인하면 조각·롤링페이퍼에 반영)
 */
export function ParticipateSheet({
  open,
  funding,
  remaining,
  onClose,
  onPrepare,
  onSubmit,
  onToast,
}: {
  open: boolean;
  funding: Funding;
  remaining: number;
  onClose: () => void;
  /** 주문 저장 + 입금 코드 발급 */
  onPrepare: (p: { nickname: string; message: string; amount: number }) => Promise<DepositPrepareResult>;
  /** [송금 완료했어요] → 입금 확인 대기 */
  onSubmit: (ticket: DepositTicket, draft: { nickname: string; message: string }) => Promise<{ ok: true } | { ok: false; message: string }>;
  onToast: (msg: string) => void;
}) {
  const [step, setStep] = useState<Step>("form");
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"piece" | "free">("piece");
  const [count, setCount] = useState(1);
  const [freeAmount, setFreeAmount] = useState(0);
  const [nickname, setNickname] = useState("");
  const [message, setMessage] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [ticket, setTicket] = useState<DepositTicket | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);

  useEffect(() => {
    if (open) {
      setStep("form");
      setMode("piece");
      setCount(1);
      setFreeAmount(0);
      setNickname("");
      setMessage("");
      setAgreed(false);
      setError(null);
      setTicket(null);
      setDraft(null);
    }
  }, [open]);

  const pieces = pieceInfo(funding.goal, funding.goal - remaining, funding.product.pieceUnit);
  /** 1회 최대 금액(MAX_GIFT_AMOUNT) 안에서 고를 수 있는 조각 수. 1조각이 한도를 넘으면 0 → 금액 직접 입력만 가능 */
  let maxCount = 0;
  while (maxCount < pieces.remaining && piecesAmount(maxCount + 1, pieces.unit, remaining) <= MAX_GIFT_AMOUNT) maxCount++;
  const pieceOk = maxCount >= 1;
  const effMode = pieceOk ? mode : "free";
  const pieceCount = Math.min(count, maxCount);
  /** 직접 입력할 수 있는 최대 금액 */
  const freeMax = Math.min(remaining, MAX_GIFT_AMOUNT);
  const amount = effMode === "piece" ? piecesAmount(pieceCount, pieces.unit, remaining) : freeAmount;
  const problem = amountProblem(amount, remaining);
  const valid = !problem && !!nickname.trim() && !!message.trim() && agreed;

  const next = async () => {
    setError(null);
    // 같은 내용으로 다시 넘어오면(2단계에서 '이전' 후 그대로) 이미 받은 입금 코드를 그대로 쓴다
    const d: Draft = { nickname: nickname.trim(), message: message.trim(), amount, pieces: effMode === "piece" ? pieceCount : null };
    if (ticket && draft && draft.nickname === d.nickname && draft.message === d.message && draft.amount === d.amount) return setStep("transfer");
    setStep("issuing");
    const r = await onPrepare({ nickname: d.nickname, message: d.message, amount: d.amount });
    if (!r.ok) {
      setError(r.message);
      return setStep("form");
    }
    setTicket({ orderId: r.orderId, depositCode: r.depositCode, amount: r.amount, kind: r.kind });
    setDraft(d);
    setStep("transfer");
  };

  const submit = async () => {
    if (!ticket || !draft) return;
    setError(null);
    setStep("submitting");
    const r = await onSubmit(ticket, draft);
    if (!r.ok) {
      setError(r.message);
      return setStep("transfer");
    }
    setStep("done");
  };

  if (step === "issuing" || step === "submitting")
    return (
      <BottomSheet open={open} onClose={() => {}} hideClose>
        <div className="flex flex-col items-center py-14">
          <Spinner className="!h-10 !w-10 !border-4" />
          <p className="mt-6 text-[19px] font-extrabold text-ink">{step === "issuing" ? "입금 코드를 만들고 있어요" : "송금 완료를 알리고 있어요"}</p>
        </div>
      </BottomSheet>
    );

  /* ------------------------------- 완료: 입금 확인 대기 ------------------------------- */
  if (step === "done" && ticket && draft)
    return (
      <BottomSheet
        open={open}
        onClose={onClose}
        hideClose
        footer={
          <Button onClick={onClose}>
            <Check size={19} /> 확인
          </Button>
        }
      >
        <div className="flex flex-col items-center pb-2 pt-6 text-center">
          <span className="flex h-16 w-16 -rotate-6 animate-pop items-center justify-center rounded-2xl bg-point text-on-point">
            <Clock size={30} strokeWidth={2.5} />
          </span>
          <p className="eyebrow mt-5 text-[11px] text-grey-500">Deposit Pending</p>
          <h2 className="mt-1.5 text-[22px] font-extrabold tracking-[-0.02em] text-ink">이제 입금을 확인할게요</h2>
          <p className="mt-2 text-[14px] leading-relaxed text-grey-600">
            통장에서 입금 코드 <b className="text-ink">{ticket.depositCode}</b>로 {won(ticket.amount)} 입금을 확인하면
            <br />
            {funding.ownerName}님의 조각과 롤링페이퍼에 반영돼요.
          </p>
        </div>
        <div className="mt-4 rotate-[-1deg] rounded-2xl bg-[#FFF6C9] p-4 shadow-[0_6px_16px_rgba(0,0,0,0.06)]">
          <p className="eyebrow text-[10px] text-grey-500">From. {draft.nickname}</p>
          <p className="mt-1.5 text-[15px] leading-relaxed text-ink">{draft.message}</p>
        </div>
        <p className="mt-4 flex items-center justify-center gap-1 pb-2 text-[12px] text-grey-500">
          <Lock size={12} /> 금액과 메시지는 {funding.ownerName}님에게만 보여요
        </p>
      </BottomSheet>
    );

  /* --------------------------------- 2단계: 계좌송금 --------------------------------- */
  if (step === "transfer" && ticket && draft)
    return (
      <BottomSheet
        open={open}
        onClose={onClose}
        eyebrow="Step 2 / 2 · Bank Transfer"
        title="이 계좌로 보내 주세요"
        description={
          <>
            {draft.pieces ? `${draft.pieces}조각 · ` : ""}
            <b className="text-ink">{won(ticket.amount)}</b> · 받는 분 통장 표시에 입금 코드를 꼭 넣어 주세요
          </>
        }
        footer={
          <div className="flex gap-2">
            <Button variant="secondary" full={false} className="!w-[88px] shrink-0" onClick={() => setStep("form")} aria-label="이전 단계">
              <ArrowLeft size={18} /> 이전
            </Button>
            <Button onClick={submit}>송금 완료했어요</Button>
          </div>
        }
      >
        {error && <ErrorBox>{error}</ErrorBox>}
        <TransferPanel amount={ticket.amount} depositCode={ticket.depositCode} onToast={onToast} />
        <p className="mb-2 mt-3 text-center text-[12px] leading-relaxed text-grey-500">입금이 확인되기 전에는 조각에 반영되지 않아요. 송금 후 꼭 아래 버튼을 눌러 주세요.</p>
      </BottomSheet>
    );

  /* --------------------------------- 1단계: 금액·메시지 --------------------------------- */

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      eyebrow="Step 1 / 2 · Send Gift"
      title="얼마나 보탤까요?"
      description={`총 ${pieces.total}조각 중 ${pieces.remaining}조각 남았어요`}
      footer={
        <Button onClick={next} disabled={!valid}>
          {effMode === "piece" ? `${pieceCount}조각 · ${won(amount)} 선물하기` : amount > 0 ? `${won(amount)} 선물하기` : "선물하기"}
        </Button>
      }
    >
      {error && <ErrorBox>{error}</ErrorBox>}
      <div className="mt-3 flex items-center gap-3 rounded-2xl border border-line p-3">
        <ProductThumb product={funding.product} size="sm" />
        <p className="line-clamp-2 text-[14px] font-medium text-grey-700">{funding.product.name}</p>
      </div>

      <div className="mt-5">
        <Segmented
          value={effMode}
          onChange={(m) => pieceOk && setMode(m)}
          options={[
            { value: "piece", label: "🧩 조각으로 선물" },
            { value: "free", label: "✏️ 금액 직접 입력" },
          ]}
        />
      </div>
      <p className="mt-2 text-[12px] text-grey-500">
        {pieceOk ? `안전한 이용을 위해 한 번에 최대 ${won(MAX_GIFT_AMOUNT)}까지 보낼 수 있어요` : `1조각이 1회 최대 금액(${won(MAX_GIFT_AMOUNT)})보다 커서 금액을 직접 입력해 보내 주세요`}
      </p>

      {effMode === "piece" ? (
        <>
          <div className="mt-4 rounded-2xl border border-line bg-canvas p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="eyebrow text-[11px] text-ink">1조각 {shortWon(pieces.unit)}</span>
              <span className="text-[12px] font-semibold text-grey-500">
                <span className="mr-1 inline-block h-2.5 w-2.5 rounded-[3px] bg-point align-middle ring-1 ring-ink/20" />
                채워진 조각 {pieces.filled}
              </span>
            </div>
            <PieceGrid total={pieces.total} filled={pieces.filled} selected={pieceCount} />
          </div>

          <div className="mt-5 flex items-center justify-between">
            <div>
              <p className="text-[13px] font-semibold text-grey-500">선물할 조각</p>
              <p className="mt-0.5 font-display text-[28px] font-black tracking-[-0.02em] text-ink">
                {pieceCount}<span className="text-[16px] font-extrabold">조각</span>
                <span className="ml-2 font-sans text-[16px] font-bold text-grey-600">{won(amount)}</span>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <StepButton label="조각 빼기" disabled={pieceCount <= 1} onClick={() => setCount(Math.max(1, pieceCount - 1))}>
                <Minus size={18} />
              </StepButton>
              <StepButton label="조각 더하기" disabled={pieceCount >= maxCount} onClick={() => setCount(Math.min(maxCount, pieceCount + 1))}>
                <Plus size={18} />
              </StepButton>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {PIECE_QUICK.filter((n) => n <= maxCount).map((n) => (
              <Chip key={n} on={pieceCount === n} onClick={() => setCount(n)}>
                {n}조각
              </Chip>
            ))}
            {maxCount > 1 && (
              <Chip on={pieceCount === maxCount} onClick={() => setCount(maxCount)}>
                {maxCount === pieces.remaining ? `남은 ${maxCount}조각 전부` : `최대 ${maxCount}조각`}
              </Chip>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="mt-6 border-b-2 border-grey-200 pb-2 focus-within:border-ink">
            <input
              inputMode="numeric"
              value={freeAmount ? freeAmount.toLocaleString("ko-KR") : ""}
              onChange={(e) => setFreeAmount(Math.min(freeMax, Number(e.target.value.replace(/\D/g, "")) || 0))}
              placeholder="금액 입력"
              className="w-full bg-transparent font-display text-[30px] font-black text-ink outline-none placeholder:font-sans placeholder:text-[26px] placeholder:font-bold placeholder:text-grey-300"
            />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {QUICK.map((q) => (
              <Chip key={q} on={false} onClick={() => setFreeAmount((a) => Math.min(freeMax, a + q))}>
                +{q >= 10000 ? `${q / 10000}만` : `${q / 1000}천`}
              </Chip>
            ))}
            {remaining > 0 && remaining <= MAX_GIFT_AMOUNT && (
              <Chip on={freeAmount === remaining} onClick={() => setFreeAmount(remaining)}>
                남은 금액 전부
              </Chip>
            )}
          </div>
          {freeAmount === remaining && <p className="mt-2 text-[13px] font-semibold text-ink">남은 금액을 모두 채우면 선물이 바로 100% 완성돼요 ✦</p>}
          {problem === "too_large" && <p className="mt-2 text-[13px] text-coral">한 번에 최대 {won(MAX_GIFT_AMOUNT)}까지 보낼 수 있어요</p>}
          {freeAmount > 0 && problem === "too_small" && <p className="mt-2 text-[13px] text-coral">1,000원부터 보낼 수 있어요</p>}
          {problem === "leaves_too_little" && <p className="mt-2 text-[13px] text-coral">보낸 뒤 100원 미만이 남지 않게 금액을 조금 바꿔 주세요</p>}
          <p className="mt-2 text-[12px] text-grey-500">선물 총액을 넘는 금액은 받지 않아요 · 최대 {won(freeMax)}</p>
        </>
      )}

      {/* 닉네임 & 롤링페이퍼 메시지 */}
      <p className="mb-2 mt-7 text-[14px] font-bold text-grey-700">닉네임</p>
      <input
        value={nickname}
        maxLength={10}
        onChange={(e) => setNickname(e.target.value)}
        placeholder="받는 분이 알아볼 수 있는 이름"
        className="h-12 w-full rounded-xl border border-line bg-white px-4 text-[16px] outline-none placeholder:text-grey-400 focus:border-ink"
      />
      <p className="mb-2 mt-5 text-[14px] font-bold text-grey-700">축하 메시지 (롤링페이퍼)</p>
      <textarea
        value={message}
        rows={3}
        maxLength={80}
        onChange={(e) => setMessage(e.target.value)}
        placeholder="받는 분에게만 보여요"
        className="w-full resize-none rounded-xl border border-line bg-[#FFFBE6] px-4 py-3 text-[16px] outline-none placeholder:text-grey-400 focus:border-ink"
      />
      <div className="mt-2 flex flex-wrap gap-2">
        {cheerPresets(funding.purpose).map((m) => (
          <Chip key={m} on={message === m} onClick={() => setMessage(m)}>
            {m}
          </Chip>
        ))}
      </div>
      <p className="mt-4 flex items-center gap-1 text-[12px] text-grey-500">
        <Lock size={12} /> 다른 친구들에게는 내 금액과 메시지가 보이지 않아요
      </p>
      <AgeConsent checked={agreed} onChange={setAgreed} className="mt-4" />
      <GiftNotice className="mb-2 mt-4" />
    </BottomSheet>
  );
}

function ErrorBox({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="mt-3 rounded-xl bg-coral-soft px-3.5 py-3 text-[14px] font-semibold text-coral">
      {children}
    </p>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`rounded-full border px-3.5 py-2 text-[13px] font-bold transition ${on ? "border-ink bg-point text-on-point" : "border-line bg-white text-grey-700 active:bg-grey-100"}`}
    >
      {children}
    </button>
  );
}

function StepButton({ label, disabled, onClick, children }: { label: string; disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-white text-ink active:bg-grey-100 disabled:text-grey-300"
    >
      {children}
    </button>
  );
}

/* ------------------------------ 링크 복사 (공유) 모달 ------------------------------ */

/** link: 짧은 공유 링크 (발급 중이면 null). 복사·카카오톡·토스 친구 모두 이 링크 하나만 넘긴다 */
export function ShareSheet({
  open,
  link,
  funding,
  onClose,
  onShare,
  onCopied,
}: {
  open: boolean;
  link: string | null;
  funding?: Funding;
  onClose: () => void;
  /** 카카오톡·토스 친구: 네이티브 공유 시트 (미지원 시 링크 복사) */
  onShare: () => void;
  onCopied: () => void;
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (open) setCopied(false);
  }, [open]);

  const copy = async () => {
    if (!link) return;
    await copyText(link);
    setCopied(true);
    onCopied();
  };

  return (
    <BottomSheet open={open} onClose={onClose} eyebrow="Your Wishlist Is Live" title="이제 링크를 보내 보세요" description="링크를 받은 친구들이 한 조각씩 채워 줘요.">
      {funding && (
        <div className="mt-3 flex items-center gap-3 rounded-2xl bg-ink p-3 text-white">
          <ProductThumb product={funding.product} size="sm" className="!bg-white" />
          <div className="min-w-0">
            <p className="truncate text-[14px] font-bold">{funding.title}</p>
            <p className="truncate text-[12px] text-white/60">{funding.product.name}</p>
          </div>
        </div>
      )}
      <div className="mt-3 flex items-center gap-2 rounded-2xl border border-line bg-canvas py-2 pl-4 pr-2">
        <Link2 size={17} className="shrink-0 text-grey-500" />
        <span className={`flex-1 truncate text-[15px] font-medium ${link ? "text-ink" : "text-grey-400"}`}>{link ?? "링크를 만들고 있어요…"}</span>
      </div>
      {funding && <FreeFeeDm funding={funding} />}
      <Button className="mt-3" variant={copied ? "weak" : "primary"} onClick={copy} disabled={!link}>
        {copied ? <Check size={19} strokeWidth={3} /> : <Copy size={18} />} {copied ? "복사 완료! 친구에게 붙여넣어 보내세요" : "링크 복사하기"}
      </Button>
      <ShareTargets onPick={(t) => (t === "copy" ? copy() : link && onShare())} />
    </BottomSheet>
  );
}

/** 링크를 만든 사람에게: 선착순 수수료 무료는 인스타 DM으로 링크를 보내면 운영자가 확인하고 적용한다 */
function FreeFeeDm({ funding }: { funding: Funding }) {
  const slots = useFreeFeeSlots();
  const box = "mt-3 rounded-2xl bg-point-soft px-4 py-3 text-[13px] leading-relaxed text-grey-700";
  if (funding.feePercent === 0)
    return (
      <p className={box}>
        <b className="text-ink">수수료 무료가 적용됐어요.</b> 선물 총액은 {won(funding.goal)}이에요.
      </p>
    );
  if (slots <= 0) return null;
  return (
    <div className={box}>
      <p className="text-[14px] font-bold text-ink">
        수수료 무료, {slots}자리 남았어요
      </p>
      <p className="mt-0.5">이 링크를 복사해서 모기빙 인스타{INSTAGRAM_ID && ` @${INSTAGRAM_ID}`} DM으로 보내 주세요. 확인한 순서대로 {FREE_FEE_SLOTS}명까지 수수료를 빼 드려요.</p>
      {INSTAGRAM_ID && (
        <a href={`https://ig.me/m/${INSTAGRAM_ID}`} target="_blank" rel="noreferrer" className="mt-2 inline-flex min-h-9 items-center font-bold text-ink underline underline-offset-4">
          인스타 DM 열기
        </a>
      )}
    </div>
  );
}

export type ShareTarget = "kakao" | "toss" | "copy";

/** 카카오톡 / 토스 친구 / 링크 복사 공유 버튼 3종 */
export function ShareTargets({ onPick }: { onPick: (target: ShareTarget) => void }) {
  return (
    <div className="mt-5 grid grid-cols-3 gap-3 pb-4">
      {(
        [
          { target: "kakao", label: "카카오톡", icon: <MessageCircle size={24} className="fill-[#3A1D1D] text-[#3A1D1D]" />, bg: "#FEE500" },
          { target: "toss", label: "토스 친구", icon: <Send size={22} className="text-white" />, bg: "#3182F6" },
          { target: "copy", label: "링크 복사", icon: <Copy size={22} className="text-ink" />, bg: "#F1F3F5" },
        ] as const
      ).map((s) => (
        <button key={s.label} onClick={() => onPick(s.target)} className="flex flex-col items-center gap-2 rounded-2xl py-2 active:bg-grey-50">
          <span className="flex h-14 w-14 items-center justify-center rounded-full" style={{ backgroundColor: s.bg }}>
            {s.icon}
          </span>
          <span className="text-[13px] font-semibold text-grey-700">{s.label}</span>
        </button>
      ))}
    </div>
  );
}
