"use client";

import { useEffect, useState } from "react";
import { KeyRound, Phone } from "lucide-react";
import type { OwnerClaimInput } from "@/lib/contribute";
import { BottomSheet, Button, Segmented } from "./ui";

type Mode = "contact" | "code";

const INPUT = "h-12 w-full rounded-xl border border-line bg-white px-4 text-[15px] text-grey-900 outline-none placeholder:text-grey-400 focus:border-ink";

/**
 * [내가 만든 선물인가요? 수령 신청하기] — 선물을 만든 기기가 아니어도 받는 사람 화면을 연다.
 *  - 연락처 확인: 선물을 만들 때 입력한 배송지의 받는 분 이름·휴대폰 번호 (선물 기간이 끝난 뒤)
 *  - 수령 코드: 선물을 만든 기기의 받는 사람 화면 아래에 보이는 코드
 */
export function ClaimSheet({ open, onClose, onClaim }: { open: boolean; onClose: () => void; onClaim: (input: OwnerClaimInput) => Promise<{ ok: true } | { ok: false; message: string }> }) {
  const [mode, setMode] = useState<Mode>("contact");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) setError(null);
  }, [open]);

  const valid = mode === "contact" ? name.trim().length > 0 && /^[0-9-\s]{9,20}$/.test(phone.trim()) : code.trim().length >= 8;

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    const r = await onClaim(mode === "contact" ? { name: name.trim(), phone: phone.trim() } : { code: code.trim() });
    setBusy(false);
    if (!r.ok) setError(r.message);
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="내가 만든 선물인가요?"
      description="본인 확인을 하면 이 기기에서 받는 사람 화면으로 바뀌고, 차액 보내기나 모바일 상품권 전환을 신청할 수 있어요."
      footer={
        <Button disabled={!valid || busy} onClick={submit}>
          {busy ? "확인하고 있어요" : "확인하고 수령 신청하기"}
        </Button>
      }
    >
      <div className="mt-4">
        <Segmented
          value={mode}
          onChange={(m) => {
            setMode(m);
            setError(null);
          }}
          options={[
            { value: "contact", label: "연락처로 확인" },
            { value: "code", label: "수령 코드로 확인" },
          ]}
        />
      </div>
      {mode === "contact" ? (
        <>
          <p className="mt-4 flex items-center gap-1 text-[14px] font-semibold text-grey-600">
            <Phone size={14} /> 선물을 만들 때 입력한 받는 분 정보
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <input className={INPUT} value={name} maxLength={20} onChange={(e) => setName(e.target.value)} placeholder="받는 분 이름" autoComplete="name" />
            <input className={INPUT} value={phone} maxLength={20} onChange={(e) => setPhone(e.target.value)} placeholder="휴대폰 번호" inputMode="tel" autoComplete="tel" />
          </div>
          <p className="mt-2 text-[12px] leading-relaxed text-grey-500">선물을 만들 때 배송지를 입력하지 않았다면 수령 코드로 확인해 주세요.</p>
        </>
      ) : (
        <>
          <p className="mt-4 flex items-center gap-1 text-[14px] font-semibold text-grey-600">
            <KeyRound size={14} /> 수령 코드
          </p>
          <input className={`${INPUT} mt-2 font-mono`} value={code} maxLength={120} onChange={(e) => setCode(e.target.value)} placeholder="수령 코드 붙여넣기" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
          <p className="mt-2 text-[12px] leading-relaxed text-grey-500">선물을 만든 기기에서 이 링크를 열면 받는 사람 화면 아래 &lsquo;수령 코드&rsquo;에서 복사할 수 있어요.</p>
        </>
      )}
      {error && (
        <p role="alert" className="mt-3 rounded-xl bg-coral-soft px-3.5 py-3 text-[14px] font-semibold text-coral">
          {error}
        </p>
      )}
      <div className="pb-2" />
    </BottomSheet>
  );
}
