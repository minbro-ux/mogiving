"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertCircle, ArrowRight, ChevronLeft, ChevronRight, Link2, MessageSquarePlus } from "lucide-react";
import { CURATED_CATEGORIES, CURATED_ITEMS, CURATED_TAGS, type CuratedCategory, type CuratedItem, curatedPieces, curatedPriceRange, curatedProduct } from "@/data/curatedItems";
import { createFunding } from "@/lib/mock";
import { type ParsedLink, linkKey, parseLinkInput } from "@/lib/crawl";
import { won } from "@/lib/format";
import { FUNDING_PERIOD_DAYS } from "@/lib/policy";
import { type FundingPurpose, purposePreset } from "@/lib/purpose";
import type { Funding } from "@/lib/types";
import { AgeConsent } from "./AgeConsent";
import { CurationRequestSheet } from "./CurationRequestSheet";
import { FeeSummary, FormField, inputClass, useFreeFeeSlots } from "./FundingForm";
import { LinkImportSheet } from "./LinkImportSheet";
import { BottomSheet, Button, Eyebrow, ProductThumb } from "./ui";
import { WishRequestSheet } from "./WishRequestSheet";

/**
 * 메인 = 원클릭 큐레이션 카탈로그.
 * 상품 고르기 → 이름·날짜 입력 → 위시리스트 링크 즉시 생성(링크 복사 모달).
 * 원하는 상품이 없으면 [찾는 선물이 없나요?]로 운영자에게 상품 링크를 보낸다 (텔레그램 알림, 운영자가 확인 후 큐레이션에 추가)
 */
export function ShopScreen({ onCreate, onBack, onToast }: { onCreate: (f: Funding) => void; onBack?: () => void; onToast: (msg: string) => void }) {
  const [category, setCategory] = useState<CuratedCategory>("전체");
  const [picked, setPicked] = useState<CuratedItem | null>(null);
  const [requestOpen, setRequestOpen] = useState(false);
  const [wishOpen, setWishOpen] = useState(false);
  const freeSlots = useFreeFeeSlots();

  const list = useMemo(() => CURATED_ITEMS.filter((p) => category === "전체" || p.category === category), [category]);

  return (
    <div className="min-h-dvh bg-canvas pb-12">
      {/* 상단 내비게이션 */}
      <header className="sticky top-0 z-20 flex h-14 items-center gap-1 border-b border-line bg-canvas/90 px-3 backdrop-blur">
        {onBack && (
          <button onClick={onBack} className="-ml-1 rounded-full p-2 text-ink active:bg-grey-100" aria-label="뒤로">
            <ChevronLeft size={24} />
          </button>
        )}
        <h1 className="font-display text-[20px] font-black tracking-[-0.04em] text-ink">mogiving</h1>
        <span className="ml-1 rounded-full bg-point px-2 py-[2px] font-display text-[10px] font-extrabold tracking-[0.08em] text-on-point">WISHLIST</span>
      </header>

      {/* 히어로 */}
      <section className="px-5 pb-2 pt-7">
        <Eyebrow>Gift Together · Piece by Piece</Eyebrow>
        <h2 className="mt-2 text-[30px] font-extrabold leading-[1.18] tracking-[-0.04em] text-ink">
          갖고 싶은 거,
          <br />
          친구들이 <span className="relative inline-block"><span className="relative z-10">한 조각씩</span><span className="absolute inset-x-[-2px] bottom-[3px] z-0 h-[11px] bg-point" aria-hidden /></span>.
        </h2>
        <p className="mt-3 text-[15px] leading-relaxed text-grey-600">선물 하나 고르고 단톡방에 링크만 올려요.<br />친구들이 조금씩 보태서 채워 줘요.</p>
        <ol className="mt-5 grid grid-cols-3 gap-2">
          {["선물 고르기", "이름·날짜 쓰기", "링크 올리기"].map((t, i) => (
            <li key={t} className="rounded-2xl border border-line bg-white px-3 py-3">
              <p className="font-display text-[20px] font-black leading-none text-ink">0{i + 1}</p>
              <p className="mt-1.5 text-[13px] font-bold tracking-[-0.02em] text-grey-600">{t}</p>
            </li>
          ))}
        </ol>
        {/* 선착순 수수료 무료 (인스타 DM 인증). 자리가 없으면 보이지 않는다 */}
        {freeSlots > 0 && (
          <p className="mt-2 flex items-center justify-between gap-2 rounded-2xl bg-point-soft px-4 py-3 text-[14px] font-bold tracking-[-0.02em] text-ink">
            <span>인스타 DM 인증하면 수수료 무료</span>
            <span className="shrink-0 text-[13px] text-grey-700">선착순 {freeSlots}자리</span>
          </p>
        )}
      </section>

      {/* 카테고리 */}
      <div className="no-scrollbar sticky top-14 z-10 mt-5 flex gap-2 overflow-x-auto bg-canvas/95 px-5 py-3 backdrop-blur">
        {CURATED_CATEGORIES.map((c) => {
          const on = category === c;
          return (
            <button
              key={c}
              onClick={() => setCategory(c)}
              aria-pressed={on}
              className={`shrink-0 rounded-full border px-4 py-2 text-[14px] font-bold transition ${on ? "border-ink bg-point text-on-point" : "border-line bg-white text-grey-600"}`}
            >
              {c}
            </button>
          );
        })}
      </div>

      {/* 큐레이션 N선 (전체 큐레이션 개수) */}
      <section className="px-5 pt-2">
        <div className="mb-3 flex items-baseline justify-between">
          <p className="text-[17px] font-extrabold tracking-[-0.02em] text-ink">요즘 갖고 싶은 {CURATED_ITEMS.length}선</p>
          <span className="font-display text-[12px] font-extrabold text-grey-400">{String(list.length).padStart(2, "0")} ITEMS</span>
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-3">
          {list.map((p) => (
            <ProductCard key={p.id} item={p} onClick={() => setPicked(p)} />
          ))}
        </div>
      </section>

      {/* 원하는 상품이 없을 때: 운영자에게 큐레이션 요청 */}
      <section className="px-5 pt-8">
        <button
          onClick={() => setRequestOpen(true)}
          className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-grey-400 bg-white px-4 py-4 text-left transition active:scale-[0.99]"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-grey-100 text-ink">
            <MessageSquarePlus size={18} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-bold text-ink">찾는 선물이 없나요?</span>
            <span className="mt-0.5 block text-[13px] text-grey-500">상품 링크를 남겨 주시면 보고 올려 드려요.</span>
          </span>
          <ChevronRight size={20} className="shrink-0 text-grey-400" />
        </button>
        <button onClick={() => setWishOpen(true)} className="mx-auto mt-4 flex items-center gap-1 text-[13px] font-semibold text-grey-500 underline-offset-2 active:underline">
          💌 친구한테 갖고 싶은 거 물어보기
        </button>
      </section>

      <QuickCreateSheet
        // 상품을 바꿔 열면 이전 상품에서 고른 옵션 등이 남지 않게 새로 만든다
        key={picked?.id ?? "none"}
        item={picked}
        onClose={() => setPicked(null)}
        onCreate={(f) => {
          setPicked(null);
          onCreate(f);
        }}
      />
      <WishRequestSheet open={wishOpen} onClose={() => setWishOpen(false)} onCopied={onToast} />
      <CurationRequestSheet open={requestOpen} onClose={() => setRequestOpen(false)} />
    </div>
  );
}

/* -------------------------- 링크 입력 (다음 선물 위시 · 2탄) -------------------------- */

type OnImport = (l: ParsedLink) => void;

/** 타이핑 도중 "https://cou" 같은 미완성 주소로 넘어가지 않도록, 도메인(.com 등)과 경로까지 들어간 주소만 붙여넣기 즉시 연다 */
function looksComplete(url: string) {
  return /^(https?:\/\/)?[^\s/]+\.[a-z]{2,}\/\S+$/i.test(url.trim());
}

/**
 * 상품 링크 입력 + 붙여넣기 (2탄 선물 위시 시트)
 * 주소만 넣어도, 쇼핑몰 앱의 [공유하기 → 복사] 글을 통째로 붙여넣어도 된다 (lib/shareText.ts가 링크·쇼핑몰·상품명·가격을 나눔).
 * 링크를 붙여넣으면 기다리지 않고 바로 상품 입력 시트를 연다. 상품명은 시트에서 가볍게 불러와 채운다.
 */
function LinkInputForm({ onImport }: { onImport: OnImport }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = (raw = value) => {
    const link = parseLinkInput(raw);
    if (!link) {
      setError("상품 링크를 찾지 못했어요. 링크가 들어 있는지 확인해 주세요");
      return;
    }
    setError(null);
    onImport(link);
  };

  /** 붙여넣은 내용에 완성된 상품 링크가 있으면 바로 연다 */
  const openIfLink = (text: string) => {
    const link = parseLinkInput(text);
    if (link && looksComplete(link.url)) onImport(link);
  };

  const paste = async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      setValue(text);
      setError(null);
      openIfLink(text);
    } catch {
      setError("클립보드에 접근할 수 없어요. 직접 붙여넣어 주세요");
    }
  };

  // 공유 글처럼 여러 줄이거나 길면 펼쳐서 보여준다
  const multiline = value.includes("\n") || value.length > 60;

  return (
    <>
      <div
        className={`mt-4 flex items-start gap-2 rounded-2xl bg-white py-1.5 pl-3.5 pr-1.5 ring-2 transition ${
          error ? "ring-coral" : "ring-transparent focus-within:ring-ink"
        }`}
      >
        <Link2 size={18} className="mt-[11px] shrink-0 text-grey-400" />
        <textarea
          value={value}
          rows={multiline ? 4 : 1}
          onPaste={(e) => openIfLink(e.clipboardData.getData("text"))}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => {
            // Enter는 가져오기, Shift+Enter는 줄바꿈 (한글 조합 중 Enter는 무시)
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder="상품 링크 또는 쇼핑몰에서 복사한 내용을 붙여넣으세요"
          aria-label="상품 링크 또는 쇼핑몰 공유 내용"
          className="min-w-0 flex-1 resize-none bg-transparent py-2 text-[15px] leading-6 text-grey-900 outline-none placeholder:text-grey-400"
        />
        {!value && (
          <button onClick={paste} className="h-10 shrink-0 px-2 text-[13px] font-semibold text-grey-500">
            붙여넣기
          </button>
        )}
        <Button size="sm" full={false} onClick={() => submit()} disabled={!value.trim()} className="h-10 px-4 text-[14px]">
          가져오기
        </Button>
      </div>
      {error && (
        <p className="mt-2 flex items-center gap-1 text-[13px] text-coral">
          <AlertCircle size={14} /> {error}
        </p>
      )}
    </>
  );
}

/* ------------------------ 다음 선물 위시(2탄) 만들기 바텀시트 ------------------------ */

/** 1차 선물 완성 후: 링크 입력 → 상품 확인(LinkImportSheet) 순서로 다음 회차 선물 위시 생성 */
export function NextWishSheet({
  open,
  round,
  ownerName,
  onClose,
  onCreate,
}: {
  open: boolean;
  round: number;
  ownerName: string;
  onClose: () => void;
  onCreate: (f: Funding) => void;
}) {
  const [link, setLink] = useState<ParsedLink | null>(null);

  useEffect(() => {
    if (open) setLink(null);
  }, [open]);

  if (!open) return null;
  if (link) return <LinkImportSheet key={linkKey(link)} link={link} round={round} initialOwnerName={ownerName} onClose={onClose} onCreate={onCreate} />;

  return (
    <BottomSheet open onClose={onClose} eyebrow={`Next Wish · Vol.${round}`} title={`다음 위시리스트 만들기 · ${round}탄`} description="갖고 싶은 다음 선물의 상품 링크를 붙여넣으세요.">
      <div className="mb-4 mt-1 rounded-2xl border border-line bg-canvas p-4 pt-0.5">
        <LinkInputForm
          onImport={setLink}
        />
      </div>
    </BottomSheet>
  );
}

/* ------------------------- 큐레이션 카드 & 원클릭 생성 시트 ------------------------- */

/** 큐레이션 카드: 상품당 한 장. 옵션 가격이 서로 다르면 가장 낮은 가격에 "~"를 붙인다 */
function ProductCard({ item, onClick }: { item: CuratedItem; onClick: () => void }) {
  const tag = CURATED_TAGS[item.id];
  const { min, varies } = curatedPriceRange(item);
  // 가장 싼 옵션의 조각 수 (옵션마다 단가가 다를 수 있어 옵션이 반영된 상품으로 계산)
  const cheapest = item.options?.length ? item.options.reduce((a, b) => (b.price < a.price ? b : a)) : undefined;
  const { total } = curatedPieces(min, curatedProduct(item, cheapest?.id).pieceUnit ?? item.pieceUnit);
  const cardProduct = curatedProduct(item, item.options?.find((o) => o.imageUrl === item.imageUrl)?.id);
  return (
    <button onClick={onClick} className="overflow-hidden rounded-2xl border border-line bg-white text-left transition active:scale-[0.98]">
      <div className="relative">
        {/* 카드는 상품 imageUrl과 같은 사진의 옵션으로 보여 준다 (기본 선택 옵션과 다른 색을 대표 사진으로 쓰고, 대체 텍스트도 그 옵션 이름으로) */}
        <ProductThumb product={cardProduct} size="lg" className="!aspect-square !rounded-none !text-[64px]" imgClassName="p-6" />
        {tag && <span className="absolute left-2.5 top-2.5 -rotate-3 rounded-md bg-point px-1.5 py-[2px] font-display text-[10px] font-black tracking-[0.06em] text-on-point">{tag}</span>}
        <span className="absolute bottom-2.5 left-2.5 rounded-full bg-ink px-2 py-[3px] font-display text-[10px] font-extrabold tracking-[0.04em] text-white">
          {total}조각{varies && "~"}
        </span>
      </div>
      <div className="px-3 pb-3.5 pt-2.5">
        <p className="truncate font-display text-[10px] font-extrabold uppercase tracking-[0.1em] text-grey-500">{item.brand}</p>
        <p className="mt-1 line-clamp-2 min-h-[36px] text-[13px] font-semibold leading-snug text-ink">{item.name}</p>
        <p className="mt-1.5 font-display text-[17px] font-black tracking-[-0.02em] text-ink">
          {won(min)}
          {varies && "~"}
        </p>
      </div>
    </button>
  );
}

const DAY = 86_400_000;
/** 선물 기간 최대 일수 (서버는 개설 시각 + 15일까지만 저장한다) */
const MAX_DAYS = Math.max(...FUNDING_PERIOD_DAYS);

/** yyyy-mm-dd (로컬 날짜) */
const ymd = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
/** 고른 날짜의 끝(23:59:59, 로컬)을 마감 시각으로 */
const endOfDay = (v: string) => {
  const [y, m, d] = v.split("-").map(Number);
  return new Date(y, m - 1, d, 23, 59, 59).getTime();
};

const OCCASIONS: { id: FundingPurpose; label: string; title: string }[] = [
  { id: "birthday", label: "🎂 생일", title: "생일 위시리스트" },
  { id: "graduation", label: "🎓 졸업·합격", title: "새 출발 위시리스트" },
  { id: "anniversary", label: "💐 기념일", title: "기념일 위시리스트" },
  { id: "general", label: "✨ 그냥 갖고 싶어", title: "위시리스트" },
];

function QuickCreateSheet({ item, onClose, onCreate }: { item: CuratedItem | null; onClose: () => void; onCreate: (f: Funding) => void }) {
  const freeSlots = useFreeFeeSlots();
  const [ownerName, setOwnerName] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [occasion, setOccasion] = useState<FundingPurpose>("birthday");
  const [date, setDate] = useState(() => ymd(Date.now() + 7 * DAY));
  // 첫 번째 옵션을 미리 골라 둔다 (상품이 바뀌면 key로 시트를 새로 만든다)
  const [optionId, setOptionId] = useState(() => item?.options?.[0]?.id);
  // 날짜 범위는 화면이 뜬 뒤 기기 시계로 정한다 (서버 렌더와 어긋나지 않게)
  const [range, setRange] = useState<{ min: string; max: string } | null>(null);
  useEffect(() => setRange({ min: ymd(Date.now() + DAY), max: ymd(Date.now() + MAX_DAYS * DAY) }), []);

  if (!item) return null;
  // 고른 옵션의 가격·사진·이름이 반영된 상품. 옵션을 바꾸면 가격·선물 총액·조각 수·상품명이 바로 바뀐다
  const p = curatedProduct(item, optionId);
  const pieces = curatedPieces(p.price, p.pieceUnit ?? item.pieceUnit);
  const priceVaries = curatedPriceRange(item).varies;
  const name = ownerName.trim();
  const validDate = !!range && date >= range.min && date <= range.max;
  const ready = !!name && validDate && agreed;
  const o = OCCASIONS.find((x) => x.id === occasion) ?? OCCASIONS[0];

  const create = () => {
    if (!ready) return;
    onCreate(
      createFunding(p, {
        ownerName: name,
        purpose: occasion,
        title: `${name}의 ${o.title}`,
        message: purposePreset(occasion).message,
        deadline: endOfDay(date),
      }),
    );
  };

  return (
    <BottomSheet
      open
      onClose={onClose}
      footer={
        <Button disabled={!ready} onClick={create}>
          내 위시리스트 링크 만들기 <ArrowRight size={19} />
        </Button>
      }
    >
      <div className="relative mt-1 overflow-hidden rounded-2xl border border-line">
        <ProductThumb product={p} size="lg" className="!aspect-[16/10] !rounded-none !text-[84px]" />
        <span className="absolute left-3 top-3 rounded-full bg-ink px-2.5 py-1 font-display text-[10px] font-extrabold tracking-[0.1em] text-white">WISHLIST PICK</span>
      </div>
      <p className="mt-4 font-display text-[11px] font-extrabold uppercase tracking-[0.12em] text-grey-500">{p.brand}</p>
      <p className="mt-1 text-[20px] font-extrabold leading-snug tracking-[-0.02em] text-ink">{p.name}</p>
      <div className="mt-3 flex items-center justify-between rounded-2xl bg-ink px-4 py-3 text-white" aria-live="polite">
        <div>
          <p className="font-display text-[10px] font-extrabold tracking-[0.12em] text-white/60">PRICE</p>
          <p className="font-display text-[20px] font-black">{won(p.price)}</p>
        </div>
        <div className="text-right">
          <p className="font-display text-[10px] font-extrabold tracking-[0.12em] text-white/60">PIECES</p>
          <p className="font-display text-[20px] font-black">{pieces.total}조각</p>
        </div>
      </div>

      {!!item.options?.length && (
        <FormField label="옵션 선택" hint={<span className="text-[12px] text-ink">필수</span>}>
          <div className="flex flex-wrap gap-2">
            {item.options.map((o) => {
              const on = o.id === optionId;
              return (
                <button
                  key={o.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setOptionId(o.id)}
                  className={`min-h-9 rounded-full px-3.5 py-1.5 text-left text-[14px] font-semibold transition ${on ? "bg-point text-on-point ring-1 ring-inset ring-ink" : "bg-grey-100 text-grey-600"}`}
                >
                  {o.label}
                  {priceVaries && <span className="ml-1.5 text-[12px] font-bold opacity-70">{won(o.price)}</span>}
                </button>
              );
            })}
          </div>
        </FormField>
      )}

      <FeeSummary basePrice={p.price} freeSlots={freeSlots} />

      <FormField label="받는 사람 이름 (닉네임)" hint={<span className="text-[12px] font-bold text-coral">필수</span>}>
        <input value={ownerName} maxLength={20} onChange={(e) => setOwnerName(e.target.value)} placeholder="예) 예진" className={inputClass} autoFocus />
        <p className="mt-1.5 text-[12px] text-grey-500">친구들이 받는 링크와 위시리스트에 이 이름이 보여요</p>
      </FormField>

      <FormField label="어떤 날인가요?">
        <div className="flex flex-wrap gap-2">
          {OCCASIONS.map((x) => (
            <button
              key={x.id}
              type="button"
              aria-pressed={occasion === x.id}
              onClick={() => setOccasion(x.id)}
              className={`h-9 rounded-full border px-3.5 text-[14px] font-bold transition ${occasion === x.id ? "border-ink bg-point text-on-point" : "border-line bg-white text-grey-600"}`}
            >
              {x.label}
            </button>
          ))}
        </div>
      </FormField>

      <FormField label={occasion === "birthday" ? "생일 (선물 마감일)" : "목표일 (선물 마감일)"} hint={<span className="text-[12px] text-grey-400">최대 {MAX_DAYS}일 뒤까지</span>}>
        <input type="date" value={date} min={range?.min} max={range?.max} onChange={(e) => setDate(e.target.value)} className={`${inputClass} font-semibold`} />
        {range && !validDate && <p className="mt-1.5 text-[13px] text-coral">내일부터 {MAX_DAYS}일 뒤까지 고를 수 있어요</p>}
      </FormField>


      <p className="mb-2 mt-5 flex items-start gap-1.5 rounded-xl bg-canvas px-3.5 py-3 text-[12px] leading-relaxed text-grey-600">
        <Link2 size={13} className="mt-[2px] shrink-0" />
        만들면 바로 링크 복사 창이 열려요. 배송지는 선물이 다 모인 뒤에 입력하면 돼요.
      </p>
      <AgeConsent checked={agreed} onChange={setAgreed} className="mb-2" />
    </BottomSheet>
  );
}
