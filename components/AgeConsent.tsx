"use client";

import { Check } from "lucide-react";
import { AGE_NOTICE } from "@/lib/policy";

/** 청소년 이용 안내 + 필수 확인 체크박스 (위시리스트 만들기·선물하기) */
export function AgeConsent({ checked, onChange, className = "" }: { checked: boolean; onChange: (v: boolean) => void; className?: string }) {
  return (
    <label className={`flex cursor-pointer items-start gap-2.5 rounded-xl border px-3.5 py-3 text-[13px] leading-relaxed transition ${checked ? "border-ink bg-point-soft" : "border-line bg-white"} ${className}`}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span
        aria-hidden
        className={`mt-[1px] flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-[1.5px] peer-focus-visible:ring-2 peer-focus-visible:ring-ink/40 ${checked ? "border-ink bg-point text-on-point" : "border-grey-300 bg-white text-transparent"}`}
      >
        <Check size={13} strokeWidth={3.5} />
      </span>
      <span className="text-grey-700">
        <b className="text-ink">[필수]</b> {AGE_NOTICE}
      </span>
    </label>
  );
}
