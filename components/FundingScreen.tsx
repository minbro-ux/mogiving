"use client";

import { useState } from "react";
import { CheckCircle2, ChevronRight, Clock, Copy, Flag, Eye, EyeOff, Info, KeyRound, Lock, Map as MapIcon, MapPin, Plus, Share2, ShieldCheck, Smartphone, Sparkles, UserCheck } from "lucide-react";
import type { MyPendingDeposit, MyRefund } from "@/lib/deposit";
import { dDay, kstDateTime, kstMonthDay, percent, shortWon, timeAgo, won } from "@/lib/format";
import { FEE_PERCENT, feeAmount } from "@/lib/fee";
import { VOUCHER_SEND_BUSINESS_DAYS } from "@/lib/policy";
import { voucherSplitText } from "@/lib/voucherSplit";
import { sumAmount } from "@/lib/mock";
import { pieceInfo } from "@/lib/pieces";
import type { Funding, FundingGift, FundingVoucher, GiftReason, Participant, ShippingAddress } from "@/lib/types";
import { GiftCardSheet } from "./GiftCardSheet";
import { GiftNotice } from "./GiftNotice";
import { NextWishSheet } from "./ShopScreen";
import { StakeMapSheet } from "./StakeMap";
import { BottomCTA, Button, Eyebrow, PieceGrid, ProductThumb, Segmented, Switch } from "./ui";
import { useNow } from "./useNow";

export type Role = "owner" | "friend";

const DAY = 86_400_000;

export function FundingScreen({
  funding,
  role,
  myPending = [],
  myRefunds = [],
  onRoleChange,
  onBrowse,
  onParticipate,
  onShare,
  onResolve,
  onToast,
  onCreateNext,
  onReport,
  onClaim,
  ownerCode,
}: {
  funding: Funding;
  role: Role;
  /** 이 기기에서 보낸 뒤 아직 입금 확인 전인 송금 */
  myPending?: MyPendingDeposit[];
  /** 선물이 먼저 채워져 돌려받을 내 초과 입금 (이 기기에서 보낸 것만) */
  myRefunds?: MyRefund[];
  /** 없으면 시점 토글을 숨긴다 (공유 링크 화면) */
  onRoleChange?: (r: Role) => void;
  /** 주최자가 선물 고르기 화면으로 돌아가는 링크. 공유 링크로 들어온 친구에게는 보이지 않는다 */
  onBrowse?: () => void;
  onParticipate: () => void;
  onShare: () => void;
  onResolve: () => void;
  onToast: (msg: string) => void;
  /** 1차 선물 완성 후 다음 위시리스트(2탄) 생성 */
  onCreateNext: (f: Funding) => void;
  /** 하단 [부적절한 선물 신고하기]. 받는 사람 본인 화면에서는 숨긴다 */
  onReport?: () => void;
  /** 공유 링크로 들어온 화면에서 [내가 만든 선물인가요? 수령 신청하기] (기간이 끝난 선물) */
  onClaim?: () => void;
  /** 받는 사람 화면: 다른 기기에서 받는 사람 화면을 열 때 쓰는 수령 코드 */
  ownerCode?: string | null;
}) {
  const [showAmounts, setShowAmounts] = useState(true);
  const [stakeOpen, setStakeOpen] = useState(false);
  const [cardOpen, setCardOpen] = useState(false);
  const [nextOpen, setNextOpen] = useState(false);
  const raised = sumAmount(funding.participants);
  const pct = percent(raised, funding.goal);
  const pieces = pieceInfo(funding.goal, raised, funding.product.pieceUnit);
  const isOwner = role === "owner";
  const { phase, resolution } = funding;
  const hasStakes = funding.participants.length > 0;
  const canMakeCard = isOwner && phase === "done" && resolution?.kind === "gift";
  const needsChoice = phase === "achieved" || phase === "under";
  // 선물 100% 완성 후 주인공 시점에만 다음 위시리스트 만들기 유도
  const showNextRound = isOwner && (phase === "achieved" || resolution?.kind === "gift");

  return (
    <div className="min-h-dvh bg-canvas pb-8">
      {/* 상단 내비게이션 */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-line bg-canvas/90 px-4 backdrop-blur">
        <span className="font-display text-[19px] font-black tracking-[-0.04em] text-ink">mogiving</span>
        <button onClick={onShare} className="-mr-1.5 rounded-full p-2.5 text-ink active:bg-grey-100" aria-label="공유">
          <Share2 size={20} />
        </button>
      </header>

      {/* 시점 전환(개발·테스트용): 수령자 본인 vs 친구. 공유 링크 화면에서는 노출하지 않는다 */}
      {onRoleChange && (
        <div className="px-5 pt-3">
          <Segmented
            value={role}
            onChange={onRoleChange}
            options={[
              { value: "owner", label: "🙋 내가 보는 화면" },
              { value: "friend", label: "👥 친구가 보는 화면" },
            ]}
          />
        </div>
      )}

      {/* 인스타 스토리 캡처용 요약 카드 */}
      <section className="px-5 pt-4">
        <StoryCard funding={funding} pct={pct} pieces={pieces} />
      </section>

      {/* 상품 정보 */}
      <section className="px-5 pt-3">
        <div className="flex items-center gap-3 rounded-2xl border border-line bg-white p-3.5">
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-[10px] font-extrabold uppercase tracking-[0.12em] text-grey-500">
              {funding.product.brand} · {funding.product.mall}
            </p>
            <p className="mt-0.5 line-clamp-2 text-[14px] font-semibold leading-snug text-ink">{funding.product.name}</p>
            {funding.product.option && <p className="mt-1 text-[12px] font-medium text-grey-500">옵션 · {funding.product.option}</p>}
          </div>
          <div className="shrink-0 text-right">
            <p className="eyebrow text-[10px] text-grey-400">Total</p>
            <p className="font-display text-[16px] font-black text-ink">{won(funding.goal)}</p>
          </div>
        </div>

        {/* 배송지: 주최자 본인 화면에만 (친구 시점·공유 링크에는 데이터 자체가 없음) */}
        {isOwner && funding.shipping && <ShippingCard shipping={funding.shipping} />}
      </section>

      {/* 조각 보드: 스탬프 티켓 */}
      <section className="px-5 pt-6">
        <div className="rounded-[24px] border border-line bg-white p-5">
          <div className="flex items-end justify-between">
            <div>
              <Eyebrow>Piece Board</Eyebrow>
              <p className="mt-1 font-display text-[30px] font-black leading-none tracking-[-0.03em] text-ink">
                {pieces.filled}
                <span className="text-[16px] font-extrabold text-grey-400"> / {pieces.total}조각</span>
              </p>
            </div>
            <span className="rounded-full bg-ink px-2.5 py-1 font-display text-[11px] font-extrabold text-white">1조각 {shortWon(pieces.unit)}</span>
          </div>
          <div className="mt-4">
            <PieceGrid total={pieces.total} filled={pieces.filled} />
          </div>
          <div className="mt-3.5 flex items-center justify-between text-[13px]">
            <span className="font-semibold text-grey-600">{hasStakes ? `${funding.participants.length}명이 채웠어요` : "첫 조각을 기다리고 있어요"}</span>
            <span className="font-bold text-ink">
              {raised < funding.goal ? (isOwner ? `${won(funding.goal - raised)} 남음` : `${pieces.remaining}조각 남음`) : "다 채워졌어요 ✦"}
            </span>
          </div>
          {isOwner && (
            <div className="mt-3 flex items-center justify-between rounded-xl bg-canvas px-3.5 py-2.5 text-[13px]">
              <span className="flex items-center gap-1 text-grey-600">
                <Lock size={12} /> 모인 금액 (나만 보여요)
              </span>
              <b className="font-display text-[15px] text-ink">{won(raised)}</b>
            </div>
          )}
          {myPending.length > 0 && <PendingNote pending={myPending} />}
          {myRefunds.length > 0 && <RefundNote refunds={myRefunds} />}
        </div>

        {hasStakes && (
          <button
            onClick={() => setStakeOpen(true)}
            className="mt-3 flex w-full items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3 text-left active:bg-grey-50"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-point text-on-point">
              <MapIcon size={17} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-bold text-ink">선물 조각 지도 보기</span>
              <span className="block text-[12px] text-grey-500">{isOwner ? "누가 어느 조각을 채웠는지 볼 수 있어요" : "선물 위에서 내 자리를 확인해요"}</span>
            </span>
            <ChevronRight size={20} className="text-grey-400" />
          </button>
        )}
      </section>

      {/* 상태 카드: 100% 완성 / 수령 방식 선택 대기 / 수령 완료 */}
      {phase !== "active" && (
        <section className="px-5 pt-6">
          <StatusCard funding={funding} raised={raised} isOwner={isOwner} onResolve={onResolve} />
        </section>
      )}
      {showNextRound && (
        <section className="px-5">
          <NextRoundBanner round={funding.round + 1} onClick={() => setNextOpen(true)} />
        </section>
      )}

      {/* 주인공 한마디 (스티커 메모) */}
      <section className="px-5 pt-6">
        <div className="relative rotate-[-0.6deg] rounded-2xl border border-ink bg-point-soft p-4 text-[15px] leading-relaxed text-ink">
          <span className="absolute -top-2.5 left-4 rotate-[-3deg] rounded-md bg-ink px-2 py-0.5 font-display text-[10px] font-extrabold tracking-[0.1em] text-white">
            FROM {funding.ownerName.toUpperCase()}
          </span>
          <p className="pt-1">{funding.ownerMessage}</p>
        </div>
      </section>

      {/* 롤링페이퍼: 받는 사람만 전체 열람, 친구는 비공개 */}
      <section className="px-5 pt-8">
        {isOwner ? (
          <>
            <div className="flex items-end justify-between">
              <div>
                <Eyebrow>Rolling Paper</Eyebrow>
                <h2 className="mt-1 text-[21px] font-extrabold tracking-[-0.02em] text-ink">
                  축하 롤링페이퍼 <span className="font-display">{funding.participants.length}</span>
                </h2>
              </div>
              {funding.participants.length > 0 && (
                <label className="flex items-center gap-2 text-[12px] font-semibold text-grey-600">
                  {showAmounts ? <Eye size={14} /> : <EyeOff size={14} />} 금액
                  <Switch checked={showAmounts} onChange={setShowAmounts} />
                </label>
              )}
            </div>
            <p className="mt-1.5 flex items-center gap-1 text-[12px] text-grey-500">
              <Lock size={12} /> 메시지와 금액은 친구들에게 보이지 않아요
            </p>
            {funding.participants.length === 0 ? (
              <div className="mt-4 rounded-2xl border border-dashed border-grey-300 bg-white py-12 text-center">
                <p className="text-4xl">💌</p>
                <p className="mt-3 text-[14px] font-medium text-grey-500">링크를 보내면 친구들의 축하가 여기에 쌓여요</p>
              </div>
            ) : (
              <Postcards participants={[...funding.participants].reverse()} ownerName={funding.ownerName} showAmount={showAmounts} />
            )}
          </>
        ) : (
          <PrivateFeed funding={funding} />
        )}
      </section>

      {/* 헤더에 뒤로가기가 없으므로, 주최자에게만 선물 고르기로 돌아가는 길을 둔다 */}
      {isOwner && onBrowse && (
        <div className="mt-8 flex justify-center px-5">
          <button onClick={onBrowse} className="inline-flex items-center gap-0.5 rounded-full px-3 py-2 text-[14px] font-semibold text-grey-500 active:bg-grey-100">
            다른 선물 둘러보기 <ChevronRight size={16} />
          </button>
        </div>
      )}

      <section className="px-5 pt-8">
        <GiftNotice />
      </section>

      {!isOwner && onClaim && phase !== "active" && (
        <div className="px-5 pt-6">
          <button
            onClick={onClaim}
            className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-ink bg-white px-4 py-3.5 text-[15px] font-bold text-ink active:bg-grey-100"
          >
            <UserCheck size={17} /> 내가 만든 선물인가요? 수령 신청하기
          </button>
        </div>
      )}

      {isOwner && ownerCode && <OwnerCodeCard code={ownerCode} onToast={onToast} />}

      {!isOwner && onReport && (
        <div className="flex justify-center px-5 pt-4">
          <button onClick={onReport} className="inline-flex items-center gap-1 rounded-full px-3 py-2 text-[13px] font-semibold text-grey-500 underline-offset-2 hover:underline active:bg-grey-100">
            <Flag size={13} /> 부적절한 선물 신고하기
          </button>
        </div>
      )}

      {/* 하단 CTA */}
      <BottomCTA>
        {isOwner ? (
          needsChoice ? (
            <Button onClick={onResolve}>{phase === "under" ? "받을 방법 고르기" : "배송지 입력하기"}</Button>
          ) : canMakeCard ? (
            <Button onClick={() => setCardOpen(true)}>
              <Sparkles size={19} /> 선물 인증 카드 보기
            </Button>
          ) : (
            <Button onClick={onShare} variant={phase === "done" ? "secondary" : "primary"}>
              <Share2 size={19} /> 친구에게 링크 공유하기
            </Button>
          )
        ) : phase === "active" ? (
          <Button onClick={onParticipate}>🧩 한 조각 선물하기</Button>
        ) : (
          <Button disabled>{phase === "under" ? "선물 기간이 끝났어요" : "완성된 선물이에요"}</Button>
        )}
      </BottomCTA>

      <StakeMapSheet
        open={stakeOpen}
        funding={funding}
        viewerIsOwner={isOwner}
        onClose={() => setStakeOpen(false)}
        onMakeCard={
          canMakeCard
            ? () => {
                setStakeOpen(false);
                setCardOpen(true);
              }
            : undefined
        }
      />
      {showNextRound && (
        <NextWishSheet
          open={nextOpen}
          round={funding.round + 1}
          ownerName={funding.ownerName}
          onClose={() => setNextOpen(false)}
          onCreate={(f) => {
            setNextOpen(false);
            onCreateNext(f);
          }}
        />
      )}
      {canMakeCard && <GiftCardSheet open={cardOpen} funding={funding} onClose={() => setCardOpen(false)} onToast={onToast} />}
    </div>
  );
}

/* ------------------------------- 스토리 요약 카드 ------------------------------- */

/**
 * 인스타 스토리에 캡처해 올리기 좋은 요약 카드: 상품 이미지 + 달성률 + D-DAY + 타이틀.
 * 금액은 담지 않는다 (조각 수와 %만)
 */
function StoryCard({ funding, pct, pieces }: { funding: Funding; pct: number; pieces: { filled: number; total: number } }) {
  const { phase, deadline, resolution } = funding;
  // 남은 기간은 화면이 뜬 뒤에 계산한다 (서버와 브라우저의 시각 차이로 하이드레이션 오류가 나지 않게)
  const now = useNow();
  const left = now === null ? Infinity : deadline - now;
  const urgent = phase === "active" && left > 0 && left <= 2 * DAY;
  const sticker =
    phase === "active" ? (
      <span className={`rotate-6 rounded-xl px-3 py-2 text-center font-display leading-none ${urgent ? "bg-coral text-white" : "bg-white text-ink"}`}>
        <span className="block text-[9px] font-extrabold tracking-[0.14em] opacity-70">D-DAY</span>
        <span className="mt-1 block text-[22px] font-black">{now === null ? "D-·" : dDay(deadline, now).replace("오늘 마감", "D-0")}</span>
      </span>
    ) : (
      <span className="rotate-6 rounded-xl bg-point px-3 py-2 text-center font-display leading-none text-on-point">
        <span className="block text-[9px] font-extrabold tracking-[0.14em] opacity-70">STATUS</span>
        <span className="mt-1 block text-[15px] font-black">
          {phase === "under" ? "기간 종료" : phase === "done" && resolution?.kind === "voucher" ? "상품권" : "완성"}
        </span>
      </span>
    );

  return (
    <article className="relative overflow-hidden rounded-[28px] bg-ink p-5 text-white shadow-[0_18px_40px_rgba(17,17,17,0.18)]">
      {/* 배경 장식 */}
      <span className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-point/15 blur-2xl" aria-hidden />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="eyebrow text-[11px] text-point">
            Wishlist{funding.round > 1 ? ` · Vol.${funding.round}` : ""}
          </p>
          <h1 className="mt-2 text-[24px] font-extrabold leading-[1.22] tracking-[-0.03em]">{funding.title}</h1>
          <p className="mt-1.5 text-[13px] font-medium text-white/60">{funding.ownerName}님의 위시리스트</p>
        </div>
        {sticker}
      </div>

      <div className="relative mt-5 overflow-hidden rounded-2xl bg-white">
        <ProductThumb product={funding.product} size="lg" className="!aspect-[5/4] !rounded-none !text-[96px]" />
        <span className="absolute bottom-3 left-3 -rotate-2 rounded-lg bg-point px-2.5 py-1 font-display text-[11px] font-black tracking-[0.06em] text-on-point ring-1 ring-ink">
          {pieces.total}조각 선물
        </span>
      </div>

      <div className="relative mt-5 flex items-end justify-between">
        <div>
          <p className="eyebrow text-[10px] text-white/50">Progress</p>
          <p className="font-display text-[56px] font-black leading-[0.9] tracking-[-0.05em] text-point">
            {Math.min(100, pct)}
            <span className="text-[26px]">%</span>
          </p>
        </div>
        <p className="pb-1 text-right font-display text-[13px] font-extrabold leading-tight text-white/80">
          {pieces.filled}/{pieces.total}
          <br />
          <span className="text-[11px] text-white/50">채워진 조각</span>
        </p>
      </div>
      <div className="relative mt-3 flex gap-[3px]" aria-hidden>
        {Array.from({ length: pieces.total }, (_, i) => (
          <span key={i} className={`h-2.5 flex-1 rounded-[2px] ${i < pieces.filled ? "bg-point" : "bg-white/15"}`} />
        ))}
      </div>
      <p className="relative mt-4 flex items-center justify-between font-display text-[10px] font-extrabold tracking-[0.14em] text-white/40">
        <span>MOGIVING · GIFT TOGETHER</span>
        <span>{kstMonthDay(funding.deadline)}</span>
      </p>
    </article>
  );
}

/* --------------------------------- 롤링페이퍼 --------------------------------- */

const PAPER = ["#FFF6C9", "#EAFBC2", "#FFE6E1", "#FFFFFF", "#E9EEF5"];
const TILT = ["-rotate-[1.4deg]", "rotate-[1deg]", "-rotate-[0.6deg]", "rotate-[1.6deg]"];

/** 포스트잇·엽서 카드로 쌓이는 롤링페이퍼 (2열) */
function Postcards({ participants, ownerName, showAmount, pending }: { participants: Participant[]; ownerName: string; showAmount: boolean; pending?: boolean }) {
  const now = useNow();
  return (
    <ul className="mt-4 columns-2 gap-3 [column-fill:_balance]">
      {participants.map((p, i) => (
        <li
          key={p.id}
          className={`mb-3 break-inside-avoid rounded-[14px] p-3.5 shadow-[0_6px_14px_rgba(17,17,17,0.07)] ring-1 ring-ink/5 ${TILT[i % TILT.length]}`}
          style={{ backgroundColor: PAPER[(p.nickname.charCodeAt(0) + i) % PAPER.length] }}
        >
          <p className="eyebrow text-[9px] text-grey-500">To. {ownerName}</p>
          <p className="postcard-lines mt-1.5 min-h-[56px] whitespace-pre-wrap break-words text-[14px] font-medium leading-7 text-ink">{p.message || "🎁"}</p>
          <div className="mt-2 flex items-end justify-between gap-1">
            <div className="min-w-0">
              <p className="truncate text-[12px] font-bold text-ink">
                From. {p.nickname}
                {p.isMe && <span className="ml-1 rounded bg-ink px-1 py-[1px] text-[9px] text-white">나</span>}
              </p>
              <p className="text-[10px] text-grey-500">{pending ? "입금 확인 중" : now === null ? "\u00A0" : timeAgo(p.createdAt, now)}</p>
            </div>
            {showAmount && <span className="shrink-0 rounded-full bg-ink px-2 py-0.5 font-display text-[11px] font-extrabold text-point">{shortWon(p.amount)}</span>}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** 친구 시점: 다른 사람의 메시지·금액은 숨기고 참여 인원과 내 메시지만 */
function PrivateFeed({ funding }: { funding: Funding }) {
  const n = funding.participants.length;
  const mine = funding.participants.filter((p) => p.isMe);
  return (
    <>
      <Eyebrow>Rolling Paper</Eyebrow>
      <h2 className="mt-1 text-[21px] font-extrabold tracking-[-0.02em] text-ink">축하 롤링페이퍼</h2>
      <div className="relative mt-4 overflow-hidden rounded-2xl border border-line bg-white px-5 py-7 text-center">
        {/* 뒤집어 놓은 엽서들 */}
        <div className="mx-auto flex w-max -space-x-6" aria-hidden>
          {PAPER.slice(0, Math.min(4, Math.max(1, n))).map((c, i) => (
            <span key={c} className={`h-14 w-12 rounded-lg border border-ink/10 ${TILT[i]}`} style={{ backgroundColor: c }} />
          ))}
        </div>
        <p className="mt-4 text-[16px] font-extrabold text-ink">{n > 0 ? `${n}장의 축하 엽서가 도착했어요` : "아직 도착한 엽서가 없어요"}</p>
        <p className="mt-1 flex items-center justify-center gap-1 text-[12px] leading-relaxed text-grey-500">
          <Lock size={12} /> 메시지와 금액은 {funding.ownerName}님만 볼 수 있어요
        </p>
      </div>
      {mine.length > 0 && (
        <>
          <p className="mt-6 text-[13px] font-bold text-grey-600">내가 보낸 엽서</p>
          <Postcards participants={mine} ownerName={funding.ownerName} showAmount />
        </>
      )}
    </>
  );
}

/** 이 기기에서 보낸 뒤 입금 확인을 기다리는 송금 */
function PendingNote({ pending }: { pending: MyPendingDeposit[] }) {
  const total = pending.reduce((s, d) => s + d.amount, 0);
  return (
    <div className="mt-3 flex items-start gap-2 rounded-xl border border-dashed border-ink/40 bg-point-soft px-3.5 py-2.5 text-[12px] leading-relaxed text-ink">
      <Clock size={14} className="mt-[2px] shrink-0" />
      <p>
        내가 보낸 <b>{won(total)}</b>({pending.map((d) => d.depositCode).join(", ")})은 <b>입금 확인 중</b>이에요. 확인되면 조각에 스탬프가 찍혀요.
      </p>
    </div>
  );
}

/** 입금 확인 때 선물이 먼저 다 채워져 반영하지 못한 내 송금. 운영자가 보낸 계좌로 돌려준다 */
function RefundNote({ refunds }: { refunds: MyRefund[] }) {
  return (
    <div className="mt-3 space-y-2">
      {refunds.map((r) => (
        <div key={r.orderId} className="flex items-start gap-2 rounded-xl border border-line bg-canvas px-3.5 py-2.5 text-[12px] leading-relaxed text-ink">
          <Info size={14} className="mt-[2px] shrink-0" />
          <p>
            {r.refund >= r.sent ? (
              <>
                내가 보낸 <b>{won(r.sent)}</b>({r.depositCode})이 확인되기 전에 선물이 먼저 다 채워졌어요.{" "}
              </>
            ) : (
              <>
                내가 보낸 {won(r.sent)}({r.depositCode}) 중 {won(r.sent - r.refund)}만 선물에 담겼어요. 선물이 먼저 다 채워져 남은{" "}
              </>
            )}
            {r.done ? (
              <>
                <b>{won(r.refund)}</b>은 <b>보내주신 계좌로 돌려드렸어요.</b>
              </>
            ) : (
              <>
                <b>{won(r.refund)}</b>은 <b>보내주신 계좌로 돌려드릴게요.</b> 확인 후 순서대로 처리해요.
              </>
            )}
          </p>
        </div>
      ))}
    </div>
  );
}

/* --------------------------------- 상태 카드 --------------------------------- */

function ShippingCard({ shipping: s }: { shipping: ShippingAddress }) {
  return (
    <div className="mt-3 rounded-2xl border border-line bg-white px-4 py-3">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-1 text-[14px] font-bold text-ink">
          <MapPin size={15} /> 선물 받을 배송지
        </p>
        <span className="flex items-center gap-1 text-[12px] text-grey-500">
          <Lock size={12} /> 나만 볼 수 있어요
        </span>
      </div>
      <p className="mt-1.5 text-[14px] text-grey-800">
        {s.name} · {s.phone}
      </p>
      <p className="mt-0.5 text-[13px] leading-snug text-grey-600">
        {s.zonecode && `(${s.zonecode}) `}
        {s.address} {s.detail}
      </p>
      {s.memo && <p className="mt-0.5 text-[12px] text-grey-500">메모: {s.memo}</p>}
    </div>
  );
}

function StatusCard({ funding, raised, isOwner, onResolve }: { funding: Funding; raised: number; isOwner: boolean; onResolve: () => void }) {
  const { phase, resolution } = funding;

  if (phase === "active") return null;

  if (phase === "done" && resolution) return <ResolutionCard resolution={resolution} feePercent={funding.feePercent ?? FEE_PERCENT} ownerName={funding.ownerName} isOwner={isOwner} />;

  const under = phase === "under";
  return (
    <div className={`rounded-[20px] border p-5 ${under ? "border-coral/30 bg-coral-soft" : "border-ink bg-point-soft"}`}>
      <Eyebrow className={under ? "!text-coral" : "!text-ink"}>{under ? "Time's Up" : "100% Complete"}</Eyebrow>
      <p className="mt-1 text-[17px] font-extrabold text-ink">{under ? "선물 기간이 끝났어요" : "선물이 다 채워졌어요! 🎉"}</p>
      <p className="mt-1 text-[14px] leading-relaxed text-grey-700">
        {isOwner
          ? under
            ? `친구들이 보낸 ${won(raised)}은 그대로 있어요. 차액 ${won(funding.goal - raised)}을 보내고 실물로 받거나, ${funding.feePercent === 0 ? "모인 금액만큼" : "모인 금액에서 수수료를 뺀 만큼"} 모바일 상품권으로 받을 수 있어요.`
            : "배송지를 알려 주시면 주문해서 보내 드려요."
          : under
            ? `보내 주신 선물은 기간이 끝나도 사라지지 않아요. ${funding.ownerName}님이 차액을 보태 실물로 받거나 모바일 상품권으로 받아요.`
            : `${funding.ownerName}님이 배송지를 입력하면 실물 선물이 발송돼요.`}
      </p>
      {isOwner && (
        <Button size="md" className="mt-4" onClick={onResolve}>
          {under ? "받을 방법 고르기" : "배송지 입력하기"}
        </Button>
      )}
    </div>
  );
}

const REASON_TEXT: Record<GiftReason, string> = {
  achieved: "친구들이 다 채워 준 선물",
  topup: "내가 차액을 보태 완성한 선물",
};

function ResolutionCard({ resolution, feePercent, ownerName, isOwner }: { resolution: FundingGift | FundingVoucher; feePercent: number; ownerName: string; isOwner: boolean }) {
  if (resolution.kind === "voucher") return <VoucherCard voucher={resolution} feePercent={feePercent} ownerName={ownerName} isOwner={isOwner} />;
  const r = resolution;

  // 친구 시점: 금액은 숨기고 전달 완료만 안내
  if (!isOwner)
    return (
      <div className="rounded-[20px] border border-ink bg-point-soft p-5 text-center">
        <p className="text-4xl">🎉</p>
        <p className="mt-2 text-[17px] font-extrabold text-ink">{ownerName}님 선물의 배송이 접수됐어요</p>
        <p className="mt-1 text-[14px] text-grey-600">같이 채워 주셔서 고마워요</p>
      </div>
    );

  const steps = ["선물 완성", "배송 접수", "배송 중", "배송 완료"];

  return (
    <div className="overflow-hidden rounded-[20px] border border-line bg-white">
      <div className="bg-ink px-5 pb-5 pt-6 text-white">
        <div className="flex h-12 w-12 animate-pop items-center justify-center rounded-full bg-point text-on-point">
          <CheckCircle2 size={28} />
        </div>
        <p className="mt-4 text-[20px] font-extrabold leading-snug">배송 접수가 끝났어요 🎉</p>
        <p className="mt-1.5 text-[14px] leading-relaxed text-white/75">{r.product.mall}에서 주문해서 아래 주소로 보내 드릴게요.</p>
      </div>

      <div className="p-5">
        {/* 진행 단계 */}
        <div className="flex items-start">
          {steps.map((s, i) => {
            const done = i <= 1;
            return (
              <div key={s} className="relative flex flex-1 flex-col items-center">
                {i > 0 && <span className={`absolute right-1/2 top-[11px] h-[2px] w-full ${done ? "bg-ink" : "bg-grey-200"}`} />}
                <span className={`relative z-10 flex h-6 w-6 items-center justify-center rounded-full ${done ? "bg-point text-on-point ring-1 ring-ink" : "bg-grey-200 text-grey-400"}`}>
                  {done ? <CheckCircle2 size={16} /> : <span className="h-2 w-2 rounded-full bg-white" />}
                </span>
                <span className={`mt-1.5 text-[12px] font-semibold ${done ? "text-ink" : "text-grey-400"}`}>{s}</span>
              </div>
            );
          })}
        </div>

        <div className="mt-5 flex items-center gap-3">
          <ProductThumb product={r.product} size="sm" />
          <div className="min-w-0">
            <p className="truncate text-[15px] font-bold text-ink">{r.product.name}</p>
            <p className="text-[13px] text-grey-500">{REASON_TEXT[r.reason]}</p>
          </div>
        </div>

        <div className="mt-4 flex gap-2.5 rounded-xl bg-canvas p-3.5 text-[13px] text-grey-700">
          <MapPin size={16} className="mt-0.5 shrink-0 text-grey-500" />
          <div>
            <p className="font-semibold text-ink">
              {r.address.name} · {r.address.phone}
            </p>
            <p className="mt-0.5">
              {r.address.zonecode && `(${r.address.zonecode}) `}
              {r.address.address} {r.address.detail}
            </p>
          </div>
        </div>

        <dl className="mt-4 space-y-2 rounded-xl bg-canvas p-3.5 text-[13px]">
          <PayRow k="친구들이 보낸 금액" v={won(r.collected)} />
          {r.extraPaid ? <PayRow k="내가 보탠 차액" v={won(r.extraPaid)} /> : null}
          <PayRow k="선물 가격" v={won(r.product.price)} />
          {feePercent > 0 ? <PayRow k={`수수료 ${feePercent}%`} v={won(feeAmount(r.product.price, feePercent))} /> : <PayRow k="수수료" v="무료" />}
        </dl>

        <p className="mt-3 flex items-center justify-center gap-1 text-[12px] text-grey-500">
          <ShieldCheck size={13} /> 모인 금액은 현금이 아닌 지정 선물 구매와 수수료에만 쓰여요
        </p>
      </div>
    </div>
  );
}

function PayRow({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between text-grey-600">
      <dt>{k}</dt>
      <dd className="font-bold text-ink">{v}</dd>
    </div>
  );
}

/** 1순위 선물 완성 후 다음 위시리스트(2탄) 만들기 유도 */
function NextRoundBanner({ round, onClick }: { round: number; onClick: () => void }) {
  return (
    <button onClick={onClick} className="mt-3 flex w-full items-center gap-3.5 rounded-[20px] bg-ink p-4 text-left text-white transition active:scale-[0.99]">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-point text-on-point">
        <Plus size={22} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] text-white/60">아직 축하 못 한 친구가 있나요?</span>
        <span className="mt-0.5 block text-[16px] font-extrabold">다음 위시리스트 만들기 · {round}탄</span>
      </span>
      <ChevronRight size={20} className="shrink-0 text-white/50" />
    </button>
  );
}

/** 모바일 상품권 전환 신청 결과 */
function VoucherCard({ voucher: v, feePercent, ownerName, isOwner }: { voucher: FundingVoucher; feePercent: number; ownerName: string; isOwner: boolean }) {
  if (!isOwner)
    return (
      <div className="rounded-[20px] border border-ink bg-point-soft p-5 text-center">
        <p className="text-4xl">🎁</p>
        <p className="mt-2 text-[17px] font-extrabold text-ink">{ownerName}님이 상품권으로 받기로 했어요</p>
        <p className="mt-1 text-[14px] text-grey-600">같이 채워 주셔서 고마워요</p>
      </div>
    );
  return (
    <div className="rounded-[20px] border border-line bg-white p-5">
      <div className="flex items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-point text-on-point">
          <Smartphone size={18} />
        </span>
        <span className="text-[16px] font-extrabold text-ink">모바일 상품권 전환을 신청했어요</span>
      </div>
      <dl className="mt-3 space-y-2 rounded-xl bg-canvas p-3.5 text-[13px]">
        {v.voucherType && <PayRow k="상품권 종류" v={v.voucherType} />}
        {v.amount !== undefined && <PayRow k={feePercent > 0 ? "전환 금액 (수수료 제외)" : "전환 금액 (수수료 무료)"} v={won(v.amount)} />}
        {v.amount !== undefined && v.voucherType && <PayRow k="지급 내역" v={voucherSplitText(v.voucherType, v.amount)} />}
        <PayRow k="신청 일시" v={kstDateTime(v.requestedAt)} />
        {v.sentAt && <PayRow k="발송 완료" v={kstDateTime(v.sentAt)} />}
      </dl>
      <p className="mt-3 text-[13px] leading-relaxed text-grey-600">
        {v.sentAt ? "입력하신 휴대폰 번호로 모바일 상품권을 보내드렸어요. 문자 메시지함을 확인해 주세요." : `영업일 기준 ${VOUCHER_SEND_BUSINESS_DAYS}일 이내 입력하신 휴대폰 번호로 모바일 상품권을 보내드려요.`}
      </p>
    </div>
  );
}


/* ------------------------------- 수령 코드 ------------------------------- */

/** 받는 사람 화면에만: 다른 기기(새 휴대폰·다른 브라우저)에서 받는 사람 화면을 열 때 입력하는 코드 */
function OwnerCodeCard({ code, onToast }: { code: string; onToast: (msg: string) => void }) {
  const [shown, setShown] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      onToast("수령 코드를 복사했어요. 안전한 곳에 보관해 주세요");
    } catch {
      setShown(true);
      onToast("복사하지 못했어요. 코드를 직접 길게 눌러 복사해 주세요");
    }
  };
  return (
    <section className="px-5 pt-6">
      <div className="rounded-2xl border border-line bg-white p-4">
        <p className="flex items-center gap-1.5 text-[14px] font-bold text-ink">
          <KeyRound size={15} /> 수령 코드
        </p>
        <p className="mt-1 text-[12px] leading-relaxed text-grey-500">
          휴대폰을 바꾸거나 다른 기기에서 선물을 받을 때 [내가 만든 선물인가요? 수령 신청하기]에 입력해요. 이 코드만 있으면 선물을 대신 받을 수 있으니 아무에게도 알려 주지 마세요.
        </p>
        <div className="mt-2.5 flex items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded-lg bg-canvas px-3 py-2 font-mono text-[13px] text-grey-800">{shown ? code : `${code.slice(0, 4)}${"•".repeat(12)}`}</code>
          <button onClick={() => setShown((v) => !v)} className="shrink-0 rounded-lg border border-line px-2.5 py-2 text-[12px] font-semibold text-grey-600 active:bg-grey-100">
            {shown ? "숨기기" : "보기"}
          </button>
          <button onClick={copy} className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-ink px-2.5 py-2 text-[12px] font-bold text-point active:opacity-80">
            <Copy size={13} /> 복사
          </button>
        </div>
      </div>
    </section>
  );
}
