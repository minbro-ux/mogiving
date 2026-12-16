"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowRight, ChevronDown, ChevronRight, Gift, Link2, Send, ShieldCheck, Sparkles, Wallet } from "lucide-react";
import { FEE_PERCENT } from "@/lib/fee";
import { INSTAGRAM_ID, fetchFreeFeeSlots } from "@/lib/feePromo";
import { AGE_NOTICE, MAX_GIFT_AMOUNT, MIN_AMOUNT } from "@/lib/policy";
import { CTA_HREF, DELIVERY_RULES, FAQS, STORIES, TAGS } from "./content";

const shortWon = (n: number) => (n >= 10_000 ? `${n / 10_000}만 원` : `${n.toLocaleString("ko-KR")}원`);

/* ------------------------------------------------------------------ */
/* 공통 조각                                                            */
/* ------------------------------------------------------------------ */

/** 화면에 들어올 때 아래에서 살짝 떠오르는 등장 애니메이션. 동작 줄이기 설정이면 바로 보인다 */
function Reveal({ children, delay = 0, className = "" }: { children: React.ReactNode; delay?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setShown(true);
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setShown(true);
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -10% 0px", threshold: 0.12 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={{ transitionDelay: shown ? `${delay}ms` : undefined }}
      className={`transition duration-700 ease-out motion-reduce:transition-none ${
        shown ? "translate-y-0 opacity-100" : "motion-safe:translate-y-6 motion-safe:opacity-0"
      } ${className}`}
    >
      {children}
    </div>
  );
}

/** 모든 시작하기 버튼 → 메인(위시리스트 만들기) */
function CtaButton({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <Link
      href={CTA_HREF}
      className={`flex h-14 w-full items-center justify-center gap-1.5 rounded-2xl bg-ink text-[17px] font-bold text-white shadow-[0_10px_24px_-10px_rgba(17,17,17,0.6)] transition active:scale-[0.98] active:bg-black ${className}`}
    >
      {children}
      <ArrowRight size={19} className="text-point" strokeWidth={2.6} />
    </Link>
  );
}

function Eyebrow({ children, dark = false }: { children: React.ReactNode; dark?: boolean }) {
  return <p className={`eyebrow text-[11px] ${dark ? "text-point" : "text-grey-500"}`}>{children}</p>;
}

function SectionTitle({ children, dark = false }: { children: React.ReactNode; dark?: boolean }) {
  return <h2 className={`mt-2 text-[26px] font-extrabold leading-[1.28] tracking-[-0.035em] ${dark ? "text-white" : "text-ink"}`}>{children}</h2>;
}

/** 형광펜 밑줄 강조 (메인 히어로와 같은 표현) */
function Mark({ children }: { children: React.ReactNode }) {
  return (
    <span className="relative inline-block">
      <span className="relative z-10">{children}</span>
      <span aria-hidden className="absolute inset-x-[-2px] bottom-[3px] z-0 h-[11px] bg-point" />
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* 1. 히어로                                                            */
/* ------------------------------------------------------------------ */

const MOCK = { total: 29, filled: 21 };

function PhoneMockup() {
  const pct = Math.round((MOCK.filled / MOCK.total) * 100);
  return (
    <div className="relative mx-auto w-[272px]">
      <div aria-hidden className="absolute -inset-8 rounded-full bg-point/25 blur-3xl" />

      <div className="relative rounded-[42px] bg-ink p-[9px] shadow-[0_30px_60px_-20px_rgba(17,17,17,0.5)]">
        <div className="relative overflow-hidden rounded-[34px] bg-canvas">
          <div aria-hidden className="absolute left-1/2 top-2 z-10 h-[22px] w-[86px] -translate-x-1/2 rounded-full bg-ink" />

          <div className="px-4 pb-5 pt-11">
            <p className="text-center font-display text-[13px] font-black tracking-[-0.03em] text-ink">mogiving</p>

            {/* 위시리스트 카드 (메인 상세 화면과 같은 블랙 카드) */}
            <div className="mt-3 rounded-2xl bg-ink p-3.5 text-white">
              <p className="eyebrow text-[9px] text-point">Yejin&apos;s Birthday Wish</p>
              <div className="mt-2 flex items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white text-[26px]">🎧</div>
                <div className="min-w-0">
                  <p className="truncate text-[14px] font-bold">에어팟 4</p>
                  <p className="text-[11px] text-white/60">1조각 1만 원 × {MOCK.total}</p>
                </div>
              </div>
              <div className="mt-3 flex items-end justify-between">
                <span className="font-display text-[30px] font-black leading-none tracking-[-0.04em] text-point">{pct}%</span>
                <span className="rounded-md bg-white px-1.5 py-0.5 font-display text-[10px] font-black text-ink">D-3</span>
              </div>
              <div className="mt-2 flex gap-[3px]" aria-hidden>
                {Array.from({ length: MOCK.total }, (_, i) => (
                  <span key={i} className={`intro-piece h-2 flex-1 rounded-[2px] ${i < MOCK.filled ? "bg-point" : "bg-white/15"}`} style={{ animationDelay: `${400 + i * 35}ms` }} />
                ))}
              </div>
              <p className="mt-2 text-[10.5px] text-white/70">
                반 친구·동아리·학원 친구 <b className="text-white">14명</b>이 채우는 중
              </p>
            </div>

            <div className="mt-3 space-y-2">
              <Bubble who="동아리 민수" text="생일 축하해!! 노캔으로 공부 집중하자 🎧" />
              <Bubble who="같은 반 지영" text="예진아 생축 🎂 한 조각 보탰어" right />
            </div>
          </div>
        </div>
      </div>

      <div className="intro-float absolute -right-4 top-[96px] rounded-full bg-point px-3 py-1.5 text-[11px] font-extrabold text-on-point shadow-lg ring-1 ring-ink">
        🧩 새 조각이 채워졌어요
      </div>
      <p className="mt-3 text-center text-[11px] text-grey-400">* 이해를 돕기 위한 예시 화면입니다</p>
    </div>
  );
}

function Bubble({ who, text, right = false }: { who: string; text: string; right?: boolean }) {
  return (
    <div className={`flex flex-col ${right ? "items-end" : "items-start"}`}>
      <span className="mb-0.5 px-1 text-[9.5px] font-semibold text-grey-500">{who}</span>
      <p className={`max-w-[88%] rounded-2xl px-3 py-2 text-[11.5px] leading-snug ${right ? "rounded-tr-md bg-point text-on-point" : "rounded-tl-md bg-white text-grey-800 shadow-sm"}`}>{text}</p>
    </div>
  );
}

/** 선착순 수수료 무료 (인스타 DM 인증). 남은 자리가 없거나 확인하지 못하면 보이지 않는다 */
function FreeFeeNotice() {
  const [slots, setSlots] = useState(0);
  useEffect(() => {
    let alive = true;
    void fetchFreeFeeSlots().then((n) => alive && setSlots(n));
    return () => {
      alive = false;
    };
  }, []);
  if (slots <= 0) return null;
  return (
    <aside aria-label="수수료 무료 안내" className="mt-6 rounded-2xl bg-point-soft px-4 py-3.5">
      <p className="flex items-center justify-between gap-2 text-[15px] font-extrabold tracking-[-0.02em] text-ink">
        <span>인스타 DM 인증하면 수수료 무료</span>
        <span className="shrink-0 text-[13px] font-bold text-grey-700">선착순 {slots}자리</span>
      </p>
      <p className="mt-1 text-[13.5px] leading-relaxed text-grey-700">
        원래는 선물 금액에 수수료 {FEE_PERCENT}%가 더해져요. 위시리스트 링크를{" "}
        <a href={`https://www.instagram.com/${INSTAGRAM_ID}`} target="_blank" rel="noreferrer" className="font-bold text-ink underline underline-offset-2">
          @{INSTAGRAM_ID}
        </a>{" "}
        DM으로 보내 주시면 확인하고 빼 드려요.
      </p>
    </aside>
  );
}

function Hero() {
  return (
    <section className="relative overflow-hidden bg-canvas px-6 pb-16 pt-12">
      <Reveal>
        <div className="flex items-center gap-1.5">
          <span className="font-display text-[20px] font-black tracking-[-0.04em] text-ink">mogiving</span>
          <span className="rounded-full bg-point px-2 py-[2px] font-display text-[10px] font-extrabold tracking-[0.08em] text-on-point">WISHLIST</span>
        </div>
        <h1 className="mt-6 text-[34px] font-extrabold leading-[1.18] tracking-[-0.045em] text-ink">
          갖고 싶은 거,
          <br />
          친구들이 <Mark>한 조각씩</Mark>.
        </h1>
        <p className="mt-4 text-[16px] leading-[1.6] text-grey-600">
          위시리스트 만들고 단톡방에 링크만 올려요.
          <br />
          애매한 선물 여러 개 대신 <b className="text-ink">진짜 갖고 싶던 선물 하나</b>를 받게 돼요.
        </p>
      </Reveal>

      <Reveal delay={150} className="mt-12">
        <PhoneMockup />
      </Reveal>

      <Reveal delay={250} className="mt-10">
        <CtaButton>10초 만에 내 위시리스트 만들기</CtaButton>
        <p className="mt-3 text-center text-[13px] text-grey-500">만들기 무료 · 친구는 가입 없이 참여 · 만 14세 이상</p>
        <FreeFeeNotice />
      </Reveal>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* 2. 공감 & Before vs After                                            */
/* ------------------------------------------------------------------ */

/** 단톡방마다 따로 골랐을 때 받는 선물 예시. 핸드크림이 겹치는 건 의도한 것 */
const SEPARATE_GIFTS = [
  { room: "반 단톡", emoji: "🧴", gift: "핸드크림" },
  { room: "동아리 단톡", emoji: "☕", gift: "커피 기프티콘" },
  { room: "학원·알바 단톡", emoji: "🧴", gift: "또 핸드크림" },
  { room: "SNS 친구", emoji: "🧦", gift: "캐릭터 양말" },
];

function Compare() {
  return (
    <section className="bg-white px-6 py-16">
      <Reveal>
        <Eyebrow>Why Mogiving</Eyebrow>
        <SectionTitle>
          축하해 줄 친구는 많은데,
          <br />
          왜 늘 애매한 선물만
          <br />
          여러 개 받을까?
        </SectionTitle>
        <p className="mt-3 text-[15.5px] leading-[1.65] text-grey-600">단톡방마다 따로 고르니까요. 내가 뭘 갖고 싶은지도 모른 채로요.</p>
      </Reveal>

      <Reveal className="mt-8">
        <div className="rounded-3xl border border-line bg-canvas p-5">
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-grey-200 px-2 py-0.5 font-display text-[11px] font-black tracking-[0.08em] text-grey-600">BEFORE</span>
            <span className="text-[15px] font-bold text-grey-800">따로 받을 때</span>
          </div>
          <ul className="mt-4 space-y-2">
            {SEPARATE_GIFTS.map(({ room, emoji, gift }) => (
              <li key={room} className="flex items-center justify-between rounded-xl bg-white px-3.5 py-3">
                <p className="text-[14px] font-semibold text-grey-800">{room}</p>
                <div className="flex items-center gap-1.5">
                  <span className="text-[18px] grayscale">{emoji}</span>
                  <span className="text-[14px] font-bold text-grey-500">{gift}</span>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-4 rounded-xl bg-grey-100 px-4 py-3 text-center text-[14.5px] font-semibold text-grey-600">
            다 고마운데, <b className="text-grey-800">갖고 싶던 에어팟은 없어요</b>
          </p>
        </div>
      </Reveal>

      <div className="my-4 flex justify-center" aria-hidden>
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-point text-on-point ring-1 ring-ink">
          <ArrowDown size={20} strokeWidth={2.6} />
        </span>
      </div>

      <Reveal>
        <div className="relative overflow-hidden rounded-3xl bg-ink p-5 text-white shadow-[0_16px_40px_-16px_rgba(17,17,17,0.6)]">
          <span aria-hidden className="pointer-events-none absolute -right-14 -top-14 h-44 w-44 rounded-full bg-point/15 blur-2xl" />
          <div className="relative flex items-center gap-2">
            <span className="rounded-md bg-point px-2 py-0.5 font-display text-[11px] font-black tracking-[0.08em] text-on-point">AFTER</span>
            <span className="text-[15px] font-bold">모기빙 링크 하나로</span>
          </div>

          <div className="relative mt-5 flex flex-wrap justify-center gap-1.5">
            {SEPARATE_GIFTS.map(({ room }) => (
              <span key={room} className="rounded-full bg-white/10 px-3 py-1 text-[12.5px] font-semibold">
                {room}
              </span>
            ))}
          </div>
          <div className="relative my-3 flex flex-col items-center">
            <span aria-hidden className="h-5 w-px bg-white/40" />
            <span className="flex items-center gap-1.5 rounded-full bg-point px-3.5 py-1.5 text-[13px] font-extrabold text-on-point">
              <Link2 size={14} strokeWidth={2.6} /> 다 같이 한 선물에
            </span>
            <span aria-hidden className="h-5 w-px bg-white/40" />
          </div>

          <div className="relative rounded-2xl bg-white p-4 text-center text-ink">
            <p className="text-[13px] font-semibold text-grey-500">흩어지던 조각이 모여</p>
            <p className="mt-1 text-[21px] font-extrabold leading-snug tracking-[-0.03em]">
              진짜 갖고 싶던
              <br />
              <Mark>선물 1개</Mark> 완성!
            </p>
            <div className="mt-3 text-[34px]">🎧</div>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* 3. 차별점 3가지                                                      */
/* ------------------------------------------------------------------ */

const POINTS = [
  {
    icon: Link2,
    title: "단톡방이 달라도 같이",
    body: "반 친구도 동아리 친구도 같은 링크로 들어와서 한 선물을 채워요. 따로 모여서 정할 필요가 없어요.",
  },
  {
    icon: Wallet,
    title: "주는 사람은 부담 없이",
    body: `앱 설치나 가입 없이 ${shortWon(MIN_AMOUNT)}부터 보탤 수 있어요. 한 번에 최대 ${shortWon(MAX_GIFT_AMOUNT)}까지고, 누가 얼마 보냈는지 친구들끼리는 안 보여요.`,
    chips: ["1만 원", "3만 원", "5만 원"],
  },
  {
    icon: Gift,
    title: "다 모이면 진짜 선물로",
    body: `${DELIVERY_RULES[0].label} ${DELIVERY_RULES[0].text} 다 못 모여도 나머지를 보태거나 기프티콘으로 받을 수 있어요.`,
  },
];

function Solution() {
  return (
    <section className="bg-canvas px-6 py-16">
      <Reveal>
        <Eyebrow>What&apos;s Different</Eyebrow>
        <SectionTitle>
          서로 모르는 친구들도,
          <br />내 링크 하나면 <Mark>한 팀</Mark>.
        </SectionTitle>
      </Reveal>

      <div className="mt-8 space-y-3">
        {POINTS.map((p, i) => (
          <Reveal key={p.title} delay={i * 90}>
            <div className="rounded-3xl border border-line bg-white p-5">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-point text-on-point">
                  <p.icon size={22} strokeWidth={2.3} />
                </span>
                <div>
                  <p className="font-display text-[11px] font-black tracking-[0.1em] text-grey-400">POINT 0{i + 1}</p>
                  <h3 className="text-[17px] font-extrabold tracking-[-0.02em] text-ink">{p.title}</h3>
                </div>
              </div>
              <p className="mt-3 text-[15px] leading-[1.65] text-grey-600">{p.body}</p>
              {p.chips && (
                <div className="mt-3 flex gap-1.5">
                  {p.chips.map((c) => (
                    <span key={c} className="rounded-full border border-line bg-canvas px-3 py-1 text-[13px] font-semibold text-grey-700">
                      {c}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* 4. 이용 방법                                                         */
/* ------------------------------------------------------------------ */

const STEPS = [
  { icon: Sparkles, tag: "10 SEC", title: "위시리스트 만들기", sub: "갖고 싶은 선물 고르고 이름이랑 날짜만 쓰면 내 링크가 나와요" },
  { icon: Send, tag: "SHARE", title: "링크 공유하기", sub: "반 단톡, 동아리 단톡, 인스타 스토리에 올려요" },
  { icon: Gift, tag: "PIECE", title: "친구들이 조각 채우기", sub: "친구가 계좌로 송금하고, 입금이 확인되면 조각이 채워져요" },
];

function HowTo() {
  return (
    <section className="bg-white px-6 py-16">
      <Reveal>
        <Eyebrow>How It Works</Eyebrow>
        <SectionTitle>이렇게 3단계예요</SectionTitle>
      </Reveal>

      <ol className="relative mt-8">
        <span aria-hidden className="absolute bottom-8 left-[21px] top-8 w-0.5 bg-line" />
        {STEPS.map((s, i) => (
          <li key={s.title} className="relative pb-4 last:pb-0">
            <Reveal delay={i * 110} className="flex gap-4">
              <span className="z-[1] flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ink text-point">
                <s.icon size={20} strokeWidth={2.4} />
              </span>
              <div className="flex-1 rounded-2xl border border-line bg-canvas px-4 py-3.5">
                <p className="font-display text-[11px] font-black tracking-[0.1em] text-grey-400">
                  STEP 0{i + 1} · {s.tag}
                </p>
                <p className="mt-0.5 text-[16px] font-extrabold tracking-[-0.02em] text-ink">{s.title}</p>
                <p className="mt-0.5 text-[14px] leading-snug text-grey-600">{s.sub}</p>
              </div>
            </Reveal>
          </li>
        ))}
      </ol>

      {/* 받는 방법 · 이용 기준 (상세 화면 GOOD TO KNOW와 같은 기준) */}
      <Reveal className="mt-8">
        <aside aria-label="받는 방법 안내" className="rounded-2xl border border-ink bg-point-soft p-4 text-[13.5px] leading-relaxed text-grey-700">
          <p className="eyebrow text-[11px] text-ink">Good to Know</p>
          <ul className="mt-2 space-y-1.5">
            {DELIVERY_RULES.map((r, i) => (
              <li key={r.label} className="flex gap-2">
                <span className="font-display text-[11px] font-black text-ink">0{i + 1}</span>
                <span>
                  <b className="text-ink">{r.label}</b> {r.text}
                </span>
              </li>
            ))}
            <li className="flex gap-2">
              <span className="font-display text-[11px] font-black text-ink">03</span>
              <span>송금은 입금 확인 후 조각에 반영되고, 송금한 날부터 7일 안에 아직 사용되지 않은 선물이라면 전액 환불받을 수 있어요.</span>
            </li>
          </ul>
          <p className="mt-3 flex items-start gap-1.5 border-t border-ink/15 pt-3 text-[12.5px] text-grey-600">
            <ShieldCheck size={15} className="mt-[2px] shrink-0 text-ink" />
            <span>
              {AGE_NOTICE} 한 번에 최대 {shortWon(MAX_GIFT_AMOUNT)}까지 보낼 수 있어요.
            </span>
          </p>
        </aside>
      </Reveal>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* 5. 활용 상황 & 예시 사례                                             */
/* ------------------------------------------------------------------ */

function Stories() {
  return (
    <section className="bg-ink py-16 text-white">
      <Reveal className="px-6">
        <Eyebrow dark>Use Cases</Eyebrow>
        <SectionTitle dark>
          이런 날에
          <br />
          <span className="text-point">모기빙 해요</span>
        </SectionTitle>
        <div className="mt-5 flex flex-wrap gap-2">
          {TAGS.map((t) => (
            <span key={t} className="rounded-full bg-white/10 px-3.5 py-1.5 text-[14px] font-semibold text-white">
              {t}
            </span>
          ))}
        </div>
      </Reveal>

      <div className="no-scrollbar mt-7 flex snap-x snap-mandatory gap-3 overflow-x-auto px-6 pb-2">
        {STORIES.map((s, i) => (
          <Reveal key={s.title} delay={i * 90} className="w-[84%] max-w-[340px] shrink-0 snap-center">
            <article className="flex h-full flex-col rounded-3xl bg-white p-5 text-ink">
              <div className="flex items-center justify-between">
                <span className="rounded-full bg-point px-2.5 py-0.5 text-[12px] font-bold text-on-point">{s.tag}</span>
                {s.isExample && <span className="rounded-md bg-grey-100 px-1.5 py-0.5 text-[11px] font-semibold text-grey-500">예시</span>}
              </div>
              <div className="mt-3 text-[36px]">{s.emoji}</div>
              <p className="mt-2 text-[16.5px] font-bold leading-[1.45] tracking-[-0.02em]">“{s.title}”</p>
              <p className="mt-2 flex-1 text-[14px] leading-[1.6] text-grey-600">{s.body}</p>
              <p className="mt-4 text-[13px] font-medium text-grey-400">— {s.who}</p>
            </article>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* 6. FAQ & 마무리                                                      */
/* ------------------------------------------------------------------ */

function Faq() {
  return (
    <section className="bg-canvas px-6 py-16">
      <Reveal>
        <Eyebrow>FAQ</Eyebrow>
        <SectionTitle>궁금한 거 모아 봤어요</SectionTitle>
      </Reveal>

      <div className="mt-7 space-y-2.5">
        {FAQS.map((f, i) => (
          <Reveal key={f.q} delay={i * 70}>
            <details className="group rounded-2xl border border-line bg-white px-5 [&_summary::-webkit-details-marker]:hidden">
              <summary className="flex cursor-pointer list-none items-center gap-3 py-[18px]">
                <span className="font-display text-[14px] font-black text-ink">Q{i + 1}</span>
                <span className="flex-1 text-[15.5px] font-semibold leading-snug text-ink">{f.q}</span>
                <ChevronDown size={20} className="shrink-0 text-grey-400 transition-transform duration-200 group-open:rotate-180" />
              </summary>
              <div className="space-y-2 border-t border-line pb-5 pt-4 text-[14.5px] leading-[1.7] text-grey-600">
                {f.a.map((line, j) => (
                  <p key={j} className={j === 0 ? "font-semibold text-ink" : ""}>
                    {line}
                  </p>
                ))}
              </div>
            </details>
          </Reveal>
        ))}
      </div>

      <Reveal className="mt-4 flex flex-wrap gap-x-4 gap-y-1">
        <Link href="/terms" className="inline-flex items-center gap-0.5 text-[13px] font-medium text-grey-500 underline-offset-2 hover:underline">
          이용약관 <ChevronRight size={14} />
        </Link>
        <Link href="/terms#refund" className="inline-flex items-center gap-0.5 text-[13px] font-medium text-grey-500 underline-offset-2 hover:underline">
          취소 및 환불 정책 <ChevronRight size={14} />
        </Link>
      </Reveal>
    </section>
  );
}

function Closing() {
  return (
    <section className="bg-white px-6 pb-14 pt-16 text-center">
      <Reveal>
        <div className="text-[44px]">🎁</div>
        <h2 className="mt-3 text-[26px] font-extrabold leading-[1.3] tracking-[-0.035em] text-ink">
          다가오는 내 생일,
          <br />
          이번엔 <Mark>진짜 갖고 싶은 거</Mark>
          <br />
          받아 보자.
        </h2>
        <CtaButton className="mt-8">지금 위시리스트 만들기</CtaButton>
      </Reveal>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* 하단 고정 CTA                                                        */
/* ------------------------------------------------------------------ */

/**
 * data-bottom-cta: globals.css 규칙이 이 요소를 보고 공통 푸터 하단 여백을 늘려 버튼이 푸터 끝을 가리지 않게 한다.
 * 높이(그라데이션 24px + 버튼 56px + pb-safe)는 그 규칙의 계산값과 맞춰 둔다
 */
function StickyCta() {
  return (
    <div data-bottom-cta className="pointer-events-none fixed bottom-0 left-1/2 z-30 w-full max-w-[520px] -translate-x-1/2">
      <div className="h-6 bg-gradient-to-t from-white to-transparent" />
      <div className="pointer-events-auto bg-white px-5 pb-safe">
        <CtaButton>10초 만에 내 위시리스트 만들기</CtaButton>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

export function IntroLanding() {
  return (
    <>
      <main className="mx-auto w-full max-w-[520px] flex-1 overflow-x-hidden bg-white md:shadow-[0_0_40px_-20px_rgba(17,17,17,0.25)]">
        <Hero />
        <Compare />
        <Solution />
        <HowTo />
        <Stories />
        <Faq />
        <Closing />
      </main>
      <StickyCta />
      <style>{`
        @keyframes intro-piece { from { opacity: 0.15; transform: scaleY(0.4) } }
        @keyframes intro-float { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-6px) } }
        .intro-piece { animation: intro-piece 0.5s cubic-bezier(0.22, 1, 0.36, 1) both; }
        .intro-float { animation: intro-float 3s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) { .intro-piece, .intro-float { animation: none; } }
      `}</style>
    </>
  );
}
