"use client";

import { useEffect, useState } from "react";
import { AlertCircle } from "lucide-react";
import { CURATION_CONTACT_MAX, CURATION_URL_MAX, parseCurationRequest } from "@/lib/curationRequest";
import { FormField, inputClass } from "./FundingForm";
import { BottomSheet, Button } from "./ui";

const ERRORS: Record<string, string> = {
  bad_url: "상품 페이지 주소(https://…)를 확인해 주세요",
  bad_contact: `알림 받을 곳은 ${CURATION_CONTACT_MAX}자까지 쓸 수 있어요`,
  too_many_requests: "요청이 너무 많아요. 잠시 후 다시 시도해 주세요",
};
const FALLBACK = "요청을 보내지 못했어요. 잠시 후 다시 시도해 주세요";

/**
 * 메인 하단 [찾는 선물이 없나요? 큐레이션 요청하기].
 * 상품 링크와 (선택) 알림 받을 곳을 받아 /api/curation-request로 운영자 텔레그램에 보낸다
 */
export function CurationRequestSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [url, setUrl] = useState("");
  const [contact, setContact] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);

  // 다시 열면 처음부터
  useEffect(() => {
    if (!open) return;
    setUrl("");
    setContact("");
    setError(null);
    setSending(false);
    setDone(false);
  }, [open]);

  const submit = async () => {
    if (sending) return;
    const parsed = parseCurationRequest({ url, contact });
    if (!parsed.ok) {
      setError(ERRORS[parsed.error]);
      return;
    }
    setError(null);
    setSending(true);
    try {
      const res = await fetch("/api/curation-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.value),
      });
      if (res.ok) {
        setDone(true);
        return;
      }
      const v = (await res.json().catch(() => ({}))) as { error?: string };
      setError((v.error && ERRORS[v.error]) || FALLBACK);
    } catch {
      setError(FALLBACK);
    } finally {
      setSending(false);
    }
  };

  if (done)
    return (
      <BottomSheet
        open={open}
        onClose={onClose}
        footer={
          <Button onClick={onClose} className="!bg-[#111111] !text-[#FFD600]">
            확인
          </Button>
        }
      >
        <div className="flex flex-col items-center px-2 pb-2 pt-8 text-center">
          <span className="text-[44px] leading-none" aria-hidden>
            🎁
          </span>
          <p className="mt-4 text-[18px] font-extrabold leading-snug tracking-[-0.02em] text-ink">요청이 접수됐어요!</p>
          <p className="mt-2 text-[15px] leading-relaxed text-grey-600">확인 후 빠르게 큐레이션에 추가해 드릴게요 🎁</p>
        </div>
      </BottomSheet>
    );

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      eyebrow="Curation Request"
      title="큐레이션 요청하기"
      description="원하는 상품 링크를 남겨주시면 확인 후 목록에 바로 올려드려요!"
      footer={
        <Button
          onClick={submit}
          loading={sending}
          disabled={!url.trim()}
          className="!bg-[#111111] !text-[#FFD600] disabled:!bg-grey-300 disabled:!text-white"
        >
          상품 등록 요청하기
        </Button>
      }
    >
      <FormField label="상품 링크 (URL)" hint={<span className="text-[12px] font-bold text-coral">필수</span>}>
        <input
          value={url}
          maxLength={CURATION_URL_MAX}
          inputMode="url"
          autoFocus
          onChange={(e) => {
            setUrl(e.target.value);
            setError(null);
          }}
          placeholder="애플·무신사·올리브영 등 상품 페이지 주소"
          className={inputClass}
        />
      </FormField>
      <FormField label="등록 완료 알림 받을 곳" hint={<span className="text-[12px] text-grey-400">선택</span>}>
        <input
          value={contact}
          maxLength={CURATION_CONTACT_MAX}
          onChange={(e) => {
            setContact(e.target.value);
            setError(null);
          }}
          placeholder="인스타 아이디 또는 연락처"
          className={inputClass}
        />
      </FormField>
      {error && (
        <p className="mt-3 flex items-center gap-1 text-[13px] text-coral">
          <AlertCircle size={14} /> {error}
        </p>
      )}
      <div className="h-4" />
    </BottomSheet>
  );
}
