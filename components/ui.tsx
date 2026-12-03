"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { mallTheme, usesMallThumb } from "@/lib/mallThumb";
import type { Product } from "@/lib/types";

/* ---------------------------------- Button --------------------------------- */

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "weak" | "danger" | "outline";
  size?: "lg" | "md" | "sm";
  full?: boolean;
  loading?: boolean;
};

const VARIANT = {
  // 핵심 CTA: 딥 블랙 + 흰 글자
  primary: "bg-ink text-white active:bg-black disabled:bg-grey-300 disabled:text-white",
  secondary: "bg-grey-100 text-ink active:bg-grey-200 disabled:text-grey-400",
  // 시그니처 라임 (글자는 항상 ink)
  weak: "bg-point text-on-point active:brightness-95 disabled:opacity-40",
  danger: "bg-coral text-white active:brightness-95 disabled:opacity-40",
  outline: "border border-ink bg-white text-ink active:bg-grey-100 disabled:border-grey-300 disabled:text-grey-400",
};
const SIZE = {
  lg: "h-14 rounded-2xl text-[17px]",
  md: "h-12 rounded-xl text-[15px]",
  sm: "h-9 rounded-[10px] px-3 text-[13px]",
};

export function Button({ variant = "primary", size = "lg", full = true, loading, className = "", children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={`${VARIANT[variant]} ${SIZE[size]} ${full ? "w-full" : ""} inline-flex items-center justify-center gap-1.5 font-bold tracking-[-0.01em] transition active:scale-[0.98] disabled:active:scale-100 ${className}`}
    >
      {loading ? <Spinner className={variant === "primary" ? "border-white/30 border-t-white" : ""} /> : children}
    </button>
  );
}

export function Spinner({ className = "" }: { className?: string }) {
  return <span className={`inline-block h-5 w-5 animate-spin rounded-full border-[2.5px] border-grey-200 border-t-ink ${className}`} />;
}

/* ------------------------------ Fixed bottom CTA ----------------------------- */

export function BottomCTA({ children }: { children: React.ReactNode }) {
  return (
    <div data-bottom-cta className="pointer-events-none fixed bottom-0 left-1/2 z-30 w-full max-w-[430px] -translate-x-1/2">
      <div className="h-6 bg-gradient-to-t from-canvas to-transparent" />
      <div className="pointer-events-auto bg-canvas px-5 pb-safe">{children}</div>
    </div>
  );
}

/* -------------------------------- Bottom sheet ------------------------------- */

export function BottomSheet({
  open,
  onClose,
  title,
  description,
  eyebrow,
  children,
  footer,
  hideClose,
}: {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  description?: React.ReactNode;
  /** 제목 위 굵은 영문 라벨 (예: SEND GIFT) */
  eyebrow?: string;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  hideClose?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 animate-fade-in bg-black/55" onClick={onClose} />
      <div className="absolute bottom-0 left-1/2 flex max-h-[92dvh] w-full max-w-[430px] -translate-x-1/2 flex-col">
        <div className="flex animate-sheet-up flex-col overflow-hidden rounded-t-[28px] bg-white">
          <div className="flex justify-center pb-1 pt-3">
            <span className="h-1 w-10 rounded-full bg-grey-200" />
          </div>
          {(title || !hideClose) && (
            <div className="flex items-start justify-between gap-3 px-6 pb-2 pt-3">
              <div>
                {eyebrow && <p className="eyebrow mb-1.5 text-[11px] text-grey-500">{eyebrow}</p>}
                {title && <h2 className="text-[21px] font-extrabold leading-snug tracking-[-0.02em] text-ink">{title}</h2>}
                {description && <p className="mt-1.5 text-[14px] leading-relaxed text-grey-600">{description}</p>}
              </div>
              {!hideClose && (
                <button onClick={onClose} className="-mr-1 rounded-full p-1 text-grey-400 active:bg-grey-100" aria-label="닫기">
                  <X size={22} />
                </button>
              )}
            </div>
          )}
          <div className="overflow-y-auto px-6 pb-4">{children}</div>
          {footer && <div className="border-t border-line px-5 pb-safe pt-3">{footer}</div>}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------- Progress bar ------------------------------- */

/** 라임 진행 막대. dark: 검정 카드 위 */
export function ProgressBar({ value, dark = false }: { value: number; dark?: boolean }) {
  return (
    <div className={`h-2.5 w-full overflow-hidden rounded-full ${dark ? "bg-white/15" : "bg-grey-100"}`}>
      <div className="h-full rounded-full bg-point transition-[width] duration-700 ease-out" style={{ width: `${Math.max(value > 0 ? 3 : 0, Math.min(100, value))}%` }} />
    </div>
  );
}

/* --------------------------------- Piece grid -------------------------------- */

/**
 * 선물 총액을 N조각으로 나눈 스탬프 티켓 격자.
 * 채워진 조각은 라임 스탬프가 찍히고, 지금 고른 조각은 점선 티켓, 남은 조각은 번호가 적힌 빈 티켓
 */
export function PieceGrid({ total, filled, selected = 0, dark = false }: { total: number; filled: number; selected?: number; dark?: boolean }) {
  const cols = total <= 12 ? 6 : total <= 32 ? 8 : 10;
  const hole = dark ? "bg-ink" : "bg-white";
  return (
    <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }} role="img" aria-label={`${total}조각 중 ${filled}조각 채워짐`}>
      {Array.from({ length: total }, (_, i) => {
        const state = i < filled ? "filled" : i < filled + selected ? "selected" : "empty";
        return (
          <span
            key={i}
            className={`relative flex aspect-[4/5] items-center justify-center overflow-hidden rounded-[7px] transition-colors duration-300 ${
              state === "filled"
                ? "bg-point text-on-point"
                : state === "selected"
                  ? "border-[1.5px] border-dashed border-ink bg-point/40 text-ink"
                  : dark
                    ? "border border-dashed border-white/25 text-white/35"
                    : "border border-dashed border-grey-300 bg-white text-grey-300"
            }`}
          >
            {state === "filled" ? (
              <span className="animate-stamp font-display text-[13px] font-black leading-none" style={{ animationDelay: `${Math.min(i, 30) * 18}ms` }}>
                ✦
              </span>
            ) : (
              <span className="font-display text-[9px] font-extrabold leading-none">{String(i + 1).padStart(2, "0")}</span>
            )}
            {/* 티켓 펀치 구멍 */}
            <span className={`absolute -left-[3px] top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full ${hole}`} aria-hidden />
            <span className={`absolute -right-[3px] top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full ${hole}`} aria-hidden />
          </span>
        );
      })}
    </div>
  );
}

/* ------------------------------- Product image ------------------------------- */

export function ProductThumb({
  product,
  size = "md",
  className = "",
  imgClassName,
}: {
  product: Product;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
  /** 큐레이션 사진의 안쪽 여백 등 (기본 p-[8%]) */
  imgClassName?: string;
}) {
  const S = {
    sm: "h-12 w-12 rounded-xl text-2xl",
    md: "h-16 w-16 rounded-2xl text-3xl",
    lg: "aspect-square w-full rounded-2xl text-6xl",
    xl: "aspect-square w-full rounded-[28px] text-[96px]",
  }[size];
  // 쇼핑몰 CDN이 핫링크를 막아 이미지가 깨지면 이모지 썸네일로 대체
  const [brokenSrc, setBrokenSrc] = useState<string | null>(null);
  const src = product.imageUrl && product.imageUrl !== brokenSrc ? product.imageUrl : undefined;
  return (
    <div className={`flex shrink-0 select-none items-center justify-center overflow-hidden ${S} ${className}`} style={{ backgroundColor: product.bg }}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={product.name}
          referrerPolicy="no-referrer"
          onError={() => setBrokenSrc(src)}
          // 큐레이션 상품은 흰 배경 공식 누끼 이미지: 4:3 등 비율이 달라도 잘리지 않게 contain + 둘레 여백, 흰 배경은 썸네일 배경색에 섞는다
          className={`h-full w-full ${product.curated ? `object-contain mix-blend-multiply ${imgClassName ?? "p-[8%]"}` : "object-cover"}`}
        />
      ) : usesMallThumb(product) ? (
        <MallThumb mall={product.mall} compact={size === "sm" || size === "md"} />
      ) : (
        <span className="drop-shadow-sm">{product.emoji}</span>
      )}
    </div>
  );
}

/**
 * 사진 없는 링크 상품의 쇼핑몰별 기본 썸네일 카드 (쿠팡·네이버·무신사·29CM·카카오·기타).
 * 부모 상자를 꽉 채우고, 작은 썸네일(compact)에서는 선물 상자만 그린다
 */
export function MallThumb({ mall, compact = false }: { mall?: string; compact?: boolean }) {
  const t = mallTheme(mall);
  return (
    <div
      role="img"
      aria-label={`${t.label} 기본 대표 이미지`}
      data-mall-thumb={t.key}
      className="relative flex h-full w-full flex-col items-center justify-center"
      style={{ backgroundColor: t.bg, backgroundImage: `radial-gradient(circle at 50% 38%, #ffffffcc 0, #ffffff00 62%)` }}
    >
      <svg viewBox="0 0 64 64" aria-hidden className={compact ? "h-[58%] w-[58%]" : "h-[38%] w-[38%] max-h-36"}>
        <ellipse cx="32" cy="58" rx="20" ry="3" fill={t.ink} opacity="0.08" />
        <rect x="10" y="26" width="44" height="30" rx="5" fill={t.accent} />
        <rect x="6" y="18" width="52" height="11" rx="4" fill={t.accent} />
        <rect x="6" y="25" width="52" height="4" fill="#000" opacity="0.08" />
        <rect x="28" y="18" width="8" height="38" fill={t.ribbon} />
        <path d="M32 18c-3-7-12-11-15-6-2.6 4.2 5 6.4 15 6zM32 18c3-7 12-11 15-6 2.6 4.2-5 6.4-15 6z" fill={t.ribbon} stroke={t.ribbon} strokeWidth="1.5" strokeLinejoin="round" />
      </svg>
      {!compact && (
        <div className="mt-[4%] flex flex-col items-center gap-1 px-4 text-center">
          <span className="rounded-full bg-white/80 px-3 py-1 text-[13px] font-bold leading-none shadow-[0_1px_2px_rgba(0,0,0,0.06)]" style={{ color: t.ink }}>
            {t.label}
          </span>
          <span className="text-[11px] font-medium text-grey-500">선물 대표 이미지</span>
        </div>
      )}
    </div>
  );
}

/* ---------------------------------- Badge ---------------------------------- */

export type BadgeTone = "point" | "ink" | "grey" | "coral" | "outline";

export function Badge({ tone = "grey", children, className = "" }: { tone?: BadgeTone; children: React.ReactNode; className?: string }) {
  const T = {
    point: "bg-point text-on-point",
    ink: "bg-ink text-white",
    grey: "bg-grey-100 text-grey-700",
    coral: "bg-coral text-white",
    outline: "border border-ink/80 text-ink",
  }[tone];
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-[3px] text-[12px] font-bold ${T} ${className}`}>{children}</span>;
}

/** 굵은 영문 라벨 (WISHLIST · PIECE · D-DAY 등) */
export function Eyebrow({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <p className={`eyebrow text-[11px] text-grey-500 ${className}`}>{children}</p>;
}

/* -------------------------------- Segmented -------------------------------- */

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode }[] }) {
  return (
    <div className="flex rounded-2xl border border-line bg-white p-1">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={`flex flex-1 items-center justify-center gap-1 rounded-xl py-2.5 text-[14px] font-bold transition ${
            value === o.value ? "bg-ink text-white" : "text-grey-500"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ---------------------------------- Switch ---------------------------------- */

export function Switch({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative h-[30px] w-[50px] shrink-0 rounded-full transition-colors ${checked ? "bg-ink" : "bg-grey-300"}`}
    >
      <span className={`absolute top-[3px] h-6 w-6 rounded-full bg-white shadow transition-all ${checked ? "left-[23px]" : "left-[3px]"}`} />
    </button>
  );
}

/* ---------------------------------- Option row ---------------------------------- */

export function OptionRow({
  icon,
  title,
  description,
  right,
  onClick,
  selected,
}: {
  icon?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  right?: React.ReactNode;
  onClick?: () => void;
  selected?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex w-full items-center gap-3.5 rounded-2xl border p-4 text-left transition active:scale-[0.99] ${
        selected ? "border-ink bg-point/25" : "border-line bg-white active:bg-grey-50"
      }`}
    >
      {icon && <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-grey-100">{icon}</div>}
      <div className="min-w-0 flex-1">
        <div className="text-[16px] font-semibold text-grey-900">{title}</div>
        {description && <div className="mt-0.5 text-[13px] leading-snug text-grey-500">{description}</div>}
      </div>
      {right}
    </button>
  );
}

/* ---------------------------------- Toast ---------------------------------- */

export function Toast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div role="status"
      className="fixed bottom-40 left-1/2 z-[60] w-[calc(100%-40px)] max-w-[390px] -translate-x-1/2 animate-toast-in rounded-2xl bg-ink px-5 py-3.5 text-center text-[15px] font-semibold text-white shadow-[0_10px_30px_rgba(0,0,0,0.25)]">
      {message}
    </div>
  );
}
