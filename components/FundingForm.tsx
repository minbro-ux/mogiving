"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, BadgeCheck, Lock, MapPin, PackageCheck } from "lucide-react";
import { FEE_PERCENT, feeAmount, goalWithFee } from "@/lib/fee";
import { FREE_FEE_SLOTS, fetchFreeFeeSlots } from "@/lib/feePromo";
import { won } from "@/lib/format";
import { FUNDING_PERIOD_DAYS } from "@/lib/policy";
import { DEFAULT_PURPOSE, FUNDING_PURPOSES, type FundingPurpose, MESSAGE_MAX, TITLE_MAX, presetTitle, purposePreset } from "@/lib/purpose";
import { toOptionItems } from "@/lib/options";
import type { ProductOption, ShippingAddress } from "@/lib/types";
import { PostcodeFields, cleanZonecode } from "./AddressSearch";
import { GiftNotice } from "./GiftNotice";

/* ------------------------- 공동 선물 만들기 시트 공통 폼 요소 ------------------------- */

export function SafetyNote() {
  return (
    <>
    <div className="mb-2 mt-5 space-y-2.5 rounded-2xl bg-grey-50 p-4 text-[13px] text-grey-700">
      <p className="flex items-center gap-2">
        <PackageCheck size={16} className="shrink-0 text-grey-500" /> 선물이 100% 완성되면 쇼핑몰에서 실물로 배송돼요
      </p>
      <p className="flex items-center gap-2">
        <BadgeCheck size={16} className="shrink-0 text-grey-500" /> 기간 안에 다 못 모여도 차액을 보태 실물로 받거나 모바일 상품권으로 받아요
      </p>
    </div>
    <GiftNotice className="mb-2 mt-3" />
    </>
  );
}

export function PeriodPicker({ value, onChange }: { value: number; onChange: (d: number) => void }) {
  return (
    <FormField label="선물 기간">
      <div className="grid grid-cols-3 gap-2">
        {FUNDING_PERIOD_DAYS.map((d) => (
          <button
            key={d}
            onClick={() => onChange(d)}
            className={`h-11 rounded-xl text-[15px] font-semibold transition ${value === d ? "bg-point text-on-point ring-1 ring-inset ring-ink" : "bg-grey-100 text-grey-600"}`}
          >
            {d}일
          </button>
        ))}
      </div>
    </FormField>
  );
}

export function FormField({ label, hint, children }: { label: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="mt-5">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-[14px] font-semibold text-grey-600">{label}</p>
        {hint}
      </div>
      {children}
    </div>
  );
}

export const inputClass =
  "h-12 w-full rounded-xl bg-grey-100 px-4 text-[16px] text-grey-900 outline-none placeholder:text-grey-400 focus:ring-2 focus:ring-ink";

/** 천 단위 콤마가 붙는 금액 입력 */
export function PriceInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex h-12 items-center rounded-xl bg-grey-100 px-4 focus-within:ring-2 focus-within:ring-ink">
      <input
        inputMode="numeric"
        value={value ? value.toLocaleString("ko-KR") : ""}
        onChange={(e) => onChange(Math.min(10_000_000, Number(e.target.value.replace(/\D/g, "")) || 0))}
        placeholder="0"
        className="min-w-0 flex-1 bg-transparent text-[16px] font-semibold text-grey-900 outline-none placeholder:text-grey-400"
      />
      <span className="text-[15px] text-grey-500">원</span>
    </div>
  );
}

/** 직접 입력한 선물 금액이 실제 판매가와 달라 생기는 배송 문제를 미리 안내한다 */
export function PriceAccuracyNotice() {
  return (
    <p className="mt-1.5 flex items-start gap-1 text-[12px] leading-relaxed text-coral">
      <AlertTriangle size={13} className="mt-[2px] shrink-0" />
      입력하신 금액이 실제 링크의 판매가와 다를 경우 선물 완성 후 배송이 제한될 수 있으니 정확한 판매가를 입력해주세요.
    </p>
  );
}

/** 시트가 열릴 때 선착순 수수료 무료 자리를 확인한다. 확인 전·실패 시 0 (평소 수수료로 안내) */
export function useFreeFeeSlots() {
  const [slots, setSlots] = useState(0);
  useEffect(() => {
    let alive = true;
    void fetchFreeFeeSlots().then((n) => alive && setSlots(n));
    return () => {
      alive = false;
    };
  }, []);
  return slots;
}

/** 선물 금액 + 플랫폼 수수료 = 최종 목표 금액. 입력한 금액에 맞춰 바로 다시 계산한다 */
export function FeeSummary({ basePrice, freeSlots = 0 }: { basePrice: number; /** 남은 선착순 수수료 무료 자리 */ freeSlots?: number }) {
  if (basePrice <= 0) return null;
  const free = freeSlots > 0;
  return (
    <div className="mt-3 rounded-2xl bg-point-soft p-4 text-[14px]">
      <dl className="space-y-2">
        <div className="flex justify-between text-grey-600">
          <dt>선물 금액</dt>
          <dd className="font-semibold text-grey-900">{won(basePrice)}</dd>
        </div>
        <div className="flex justify-between text-grey-600">
          <dt>플랫폼 수수료 {FEE_PERCENT}%</dt>
          <dd className="font-semibold text-grey-900">
            {free ? (
              <>
                <s className="mr-1.5 font-medium text-grey-500">{won(feeAmount(basePrice))}</s>
                무료
              </>
            ) : (
              <>+ {won(feeAmount(basePrice))}</>
            )}
          </dd>
        </div>
        <div className="flex items-baseline justify-between border-t border-grey-200 pt-2">
          <dt className="font-bold text-grey-900">선물 총액</dt>
          <dd className="text-[18px] font-bold text-ink">{won(goalWithFee(basePrice, free ? 0 : undefined))}</dd>
        </div>
      </dl>
      {free ? (
        <p className="mt-2.5 text-[12px] leading-relaxed text-grey-600">
          <b className="text-ink">선착순 {FREE_FEE_SLOTS}명 수수료 무료, 지금 {freeSlots}자리 남았어요.</b> 링크를 만드는 순서대로 적용되고, 그 사이 마감되면 수수료 {FEE_PERCENT}%가 더해져요.
        </p>
      ) : (
        <>
          <p className="mt-2.5 text-[12px] leading-relaxed text-grey-600">안전한 선물 전달을 위한 운영 수수료 {FEE_PERCENT}%가 포함된 금액으로 위시리스트가 만들어져요.</p>
          <p className="mt-1 text-[12px] text-grey-500">선물 총액은 100원 단위로 올림돼요.</p>
        </>
      )}
    </div>
  );
}

/* ---------------------------- 목적 · 제목 · 한마디 ---------------------------- */

export type PurposeDraft = { purpose: FundingPurpose; title: string; message: string };

/** 목적을 고른 직후의 기본 문구. 2탄 이상이면 제목 뒤에 회차가 붙는다 */
export const purposeDraft = (purpose: FundingPurpose = DEFAULT_PURPOSE, round = 1): PurposeDraft => ({
  purpose,
  title: presetTitle(purpose, round),
  message: purposePreset(purpose).message,
});

/** 저장용 목적·제목·한마디. 입력칸을 비워 두면 고른 목적의 기본 문구로 채운다 */
export const purposeText = (d: PurposeDraft, round = 1) => ({
  purpose: d.purpose,
  title: d.title.trim() || presetTitle(d.purpose, round),
  message: d.message.trim() || purposePreset(d.purpose).message,
});

/** 선물 목적 칩 + 제목·한마디. 칩을 누르면 두 칸이 그 목적의 기본 문구로 바뀌고, 이후 자유롭게 고쳐 쓸 수 있다 */
export function PurposeFields({ value, round = 1, onChange }: { value: PurposeDraft; round?: number; onChange: (v: PurposeDraft) => void }) {
  return (
    <>
      <FormField label="어떤 선물인가요?">
        <div className="flex flex-wrap gap-2">
          {FUNDING_PURPOSES.map((p) => {
            const on = value.purpose === p.id;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={on}
                onClick={() => onChange(purposeDraft(p.id, round))}
                className={`h-9 rounded-full px-3.5 text-[14px] font-semibold transition ${on ? "bg-point text-on-point ring-1 ring-inset ring-ink" : "bg-grey-100 text-grey-600"}`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </FormField>
      <FormField label="선물 제목">
        <input
          value={value.title}
          maxLength={TITLE_MAX}
          onChange={(e) => onChange({ ...value, title: e.target.value })}
          placeholder={presetTitle(value.purpose, round)}
          className={inputClass}
        />
      </FormField>
      <FormField label="친구들에게 한마디" hint={<span className="text-[12px] text-grey-400">{value.message.length}/{MESSAGE_MAX}</span>}>
        <textarea
          value={value.message}
          rows={3}
          maxLength={MESSAGE_MAX}
          onChange={(e) => onChange({ ...value, message: e.target.value })}
          placeholder={purposePreset(value.purpose).message}
          className="w-full resize-none rounded-xl bg-grey-100 px-4 py-3 text-[16px] text-grey-900 outline-none placeholder:text-grey-400 focus:ring-2 focus:ring-ink"
        />
      </FormField>
    </>
  );
}

/* ---------------------------- 이름 · 옵션 · 배송지 ---------------------------- */

/** 공동 선물 주인공 이름 (필수). 친구 화면과 공유 제목·미리보기에 그대로 나간다 */
export function OwnerNameField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <FormField label="내 이름" hint={<span className="text-[12px] text-ink">필수</span>}>
      <input value={value} maxLength={20} onChange={(e) => onChange(e.target.value)} placeholder="친구들이 알아볼 수 있는 이름" className={inputClass} />
      <p className="mt-1.5 text-[12px] text-grey-500">공유 링크와 선물 화면에 이 이름으로 표시돼요</p>
    </FormField>
  );
}

/**
 * 옵션 입력이 끝났는지. 고를 목록이 있으면 구매 가능한 옵션 하나를 골라야 하고(allowCustom이면 직접 입력도 허용), 없으면 선택 사항이다
 */
export function optionReady(value: string, options?: ProductOption[], allowCustom = false) {
  const items = toOptionItems(options);
  if (!items.length) return true;
  const picked = items.find((o) => o.label === value);
  if (picked) return !picked.soldOut;
  return allowCustom && !!value.trim();
}

/**
 * 옵션 (색상 / 사이즈 / 용량 등)
 * - options가 있으면 칩을 눌러 고른다. allowCustom이면 목록이 틀렸을 때를 위해 '직접 입력' 칩을 함께 둔다 (링크 상품)
 * - options가 없으면 직접 입력칸 (큐레이션 단품은 호출하는 쪽에서 아예 숨긴다)
 */
export function OptionField({ value, onChange, options, allowCustom = false }: { value: string; onChange: (v: string) => void; options?: ProductOption[]; allowCustom?: boolean }) {
  const [custom, setCustom] = useState(false);
  const items = toOptionItems(options);
  const input = <input value={value} maxLength={40} onChange={(e) => onChange(e.target.value)} placeholder="예) 스페이스 그레이 / 256GB" className={inputClass} />;
  if (!items.length)
    return (
      <FormField label="옵션 (색상 / 사이즈 / 용량 등)" hint={<span className="text-[12px] text-grey-400">선택</span>}>
        {input}
      </FormField>
    );
  const chip = (on: boolean) => `min-h-9 rounded-full px-3.5 py-1.5 text-[14px] font-semibold transition ${on ? "bg-point text-on-point ring-1 ring-inset ring-ink" : "bg-grey-100 text-grey-600"}`;
  return (
    <FormField label="옵션 선택" hint={<span className="text-[12px] text-ink">필수</span>}>
      <div className="flex flex-wrap gap-2">
        {items.map((o) =>
          o.soldOut ? (
            // 품절: 보여주기만 하고 누를 수 없다 (disabled라 클릭·키보드 선택 모두 막힘)
            <button
              key={o.label}
              type="button"
              disabled
              aria-disabled
              aria-label={`${o.label} 품절`}
              className="min-h-9 cursor-not-allowed rounded-full bg-grey-50 px-3.5 py-1.5 text-[14px] font-medium text-grey-300"
            >
              <span className="line-through">{o.label}</span>
              <span className="ml-1 text-[11px]">품절</span>
            </button>
          ) : (
            <button
              key={o.label}
              type="button"
              aria-pressed={!custom && value === o.label}
              onClick={() => {
                setCustom(false);
                onChange(o.label);
              }}
              className={chip(!custom && value === o.label)}
            >
              {o.label}
            </button>
          ),
        )}
        {allowCustom && (
          <button
            type="button"
            aria-pressed={custom}
            onClick={() => {
              setCustom(true);
              onChange("");
            }}
            className={chip(custom)}
          >
            직접 입력
          </button>
        )}
      </div>
      {custom && <div className="mt-2">{input}</div>}
      {!items.some((o) => !o.soldOut) && <p className="mt-2 text-[13px] text-coral">모든 옵션이 품절이라 지금은 공동 선물을 만들 수 없어요{allowCustom ? ". 다른 옵션은 직접 입력해 주세요" : ""}</p>}
    </FormField>
  );
}

/**
 * 링크 상품용 옵션 칸: 직접 입력칸은 늘 그대로 두고, 쇼핑몰에서 옵션을 찾았으면 그 아래에 칩을 보여준다.
 * 칩을 누르면 입력칸이 그 옵션으로 채워진다(고른 뒤에도 글자를 고칠 수 있다). 품절 칩은 회색으로 보여주기만 한다.
 * 옵션은 백그라운드에서 늦게 도착할 수 있으므로 입력값을 바꾸거나 필수로 만들지 않는다.
 */
export function OptionSuggestField({ value, onChange, options }: { value: string; onChange: (v: string) => void; options?: ProductOption[] }) {
  const items = toOptionItems(options);
  const soldOutPicked = items.some((o) => o.soldOut && o.label === value.trim());
  return (
    <FormField label="옵션 (색상 / 사이즈 / 용량 등)" hint={<span className="text-[12px] text-grey-400">선택</span>}>
      <input value={value} maxLength={40} onChange={(e) => onChange(e.target.value)} placeholder="예) 스페이스 그레이 / 256GB" className={inputClass} />
      {items.length > 0 && (
        <div className="mt-2.5">
          <p className="mb-1.5 text-[12px] text-grey-500">쇼핑몰에서 찾은 옵션이에요. 누르면 바로 입력돼요</p>
          <div className="flex flex-wrap gap-2">
            {items.map((o) =>
              o.soldOut ? (
                <button key={o.label} type="button" disabled aria-disabled aria-label={`${o.label} 품절`} className="min-h-9 cursor-not-allowed rounded-full bg-grey-50 px-3.5 py-1.5 text-[14px] font-medium text-grey-300">
                  <span className="line-through">{o.label}</span>
                  <span className="ml-1 text-[11px]">품절</span>
                </button>
              ) : (
                <button
                  key={o.label}
                  type="button"
                  aria-pressed={value.trim() === o.label}
                  onClick={() => onChange(o.label)}
                  className={`min-h-9 rounded-full px-3.5 py-1.5 text-[14px] font-semibold transition ${value.trim() === o.label ? "bg-point text-on-point ring-1 ring-inset ring-ink" : "bg-grey-100 text-grey-600"}`}
                >
                  {o.label}
                </button>
              ),
            )}
          </div>
        </div>
      )}
      {soldOutPicked && <p className="mt-2 text-[13px] text-coral">품절된 옵션이에요. 다른 옵션을 골라 주세요</p>}
    </FormField>
  );
}

export const EMPTY_SHIPPING: ShippingAddress = { name: "", phone: "", address: "", detail: "", memo: "" };

/** 비어 있음 / 필수 항목(이름·연락처·주소) 모두 입력 / 일부만 입력 */
export function shippingStatus(s: ShippingAddress): "empty" | "complete" | "partial" {
  const filled = [s.name, s.phone, s.address, s.detail, s.memo ?? ""].some((v) => v.trim());
  if (!filled) return "empty";
  const phoneOk = s.phone.replace(/\D/g, "").length >= 9;
  return s.name.trim() && phoneOk && s.address.trim() ? "complete" : "partial";
}

/** 폼 값 → 저장용 배송지 (입력하지 않았으면 undefined) */
export function toShipping(s: ShippingAddress): ShippingAddress | undefined {
  if (shippingStatus(s) !== "complete") return undefined;
  const memo = s.memo?.trim();
  const zonecode = cleanZonecode(s.zonecode);
  return { name: s.name.trim(), phone: s.phone.trim(), ...(zonecode ? { zonecode } : {}), address: s.address.trim(), detail: s.detail.trim(), ...(memo ? { memo } : {}) };
}

/** 선물 수령용 배송지. 지금 비워 두면 선물 완성 후 수령 단계에서 입력한다 */
export function ShippingFields({ value, onChange }: { value: ShippingAddress; onChange: (v: ShippingAddress) => void }) {
  const set = (patch: Partial<ShippingAddress>) => onChange({ ...value, ...patch });
  const partial = shippingStatus(value) === "partial";
  return (
    <div className="mt-6 rounded-2xl border border-grey-200 p-4">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-1 text-[15px] font-bold text-grey-900">
          <MapPin size={16} /> 배송지 정보
        </p>
        <span className="text-[12px] text-grey-400">선택 · 나중에 입력해도 돼요</span>
      </div>
      <p className="mt-1 flex items-center gap-1 text-[12px] font-medium text-ink">
        <Lock size={12} /> 배송 정보는 친구들에게 공개되지 않습니다.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <input value={value.name} maxLength={20} onChange={(e) => set({ name: e.target.value })} placeholder="수령인 이름" className={inputClass} />
        <input value={value.phone} maxLength={20} inputMode="tel" onChange={(e) => set({ phone: e.target.value })} placeholder="연락처" className={inputClass} />
      </div>
      <PostcodeFields value={value} onChange={set} inputClassName={inputClass} />
      <input value={value.memo ?? ""} maxLength={60} onChange={(e) => set({ memo: e.target.value })} placeholder="배송 메모 (예: 부재 시 문 앞)" className={`${inputClass} mt-2`} />
      {partial && <p className="mt-2 text-[13px] text-coral">수령인 이름, 연락처, 주소를 모두 입력하거나 전부 비워주세요</p>}
    </div>
  );
}
