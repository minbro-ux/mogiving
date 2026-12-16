"use client";

import { useEffect, useState } from "react";
import { COMPANY } from "@/lib/company";
import { REPORT_REASONS, type ReportReason } from "@/lib/policy";
import { BottomSheet, Button } from "./ui";

/** [부적절한 선물 신고하기] 시트. 신고는 운영자에게 바로 전달된다 (/api/report) */
export function ReportSheet({ open, shareId, onClose, onToast }: { open: boolean; shareId: string | null; onClose: () => void; onToast: (msg: string) => void }) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [detail, setDetail] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setReason(null);
      setDetail("");
      setError(null);
      setSending(false);
    }
  }, [open]);

  const send = async () => {
    if (!reason) return;
    if (!shareId) return setError("선물 링크를 준비하고 있어요. 잠시 후 다시 시도해 주세요");
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shareId, reason, detail: detail.trim() }),
      });
      if (!res.ok) throw new Error(String(res.status));
      onToast("신고가 접수됐어요. 운영자가 빠르게 확인할게요");
      onClose();
    } catch {
      setError(`신고를 보내지 못했어요. 잠시 후 다시 시도하거나 ${COMPANY.email}로 알려 주세요`);
    } finally {
      setSending(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      eyebrow="Report"
      title="부적절한 선물 신고하기"
      description="강요나 부적절한 선물 요청이 확인되면 선물을 중단하고, 보낸 금액은 원래 보낸 분께 돌려드려요."
      footer={
        <Button variant="danger" disabled={!reason || sending} onClick={send}>
          {sending ? "보내는 중…" : "신고하기"}
        </Button>
      }
    >
      {error && (
        <p role="alert" className="mt-3 rounded-xl bg-coral-soft px-3.5 py-3 text-[14px] font-semibold text-coral">
          {error}
        </p>
      )}
      <div className="mt-4 flex flex-col gap-2" role="radiogroup" aria-label="신고 사유">
        {REPORT_REASONS.map((r) => (
          <button
            key={r}
            type="button"
            role="radio"
            aria-checked={reason === r}
            onClick={() => setReason(r)}
            className={`rounded-xl border px-4 py-3 text-left text-[14px] font-semibold transition ${reason === r ? "border-ink bg-point-soft text-ink" : "border-line bg-white text-grey-700 active:bg-grey-100"}`}
          >
            {r}
          </button>
        ))}
      </div>
      <textarea
        value={detail}
        rows={3}
        maxLength={300}
        onChange={(e) => setDetail(e.target.value)}
        placeholder="상황을 알려 주시면 더 빠르게 확인할 수 있어요 (선택)"
        className="mb-2 mt-4 w-full resize-none rounded-xl border border-line bg-white px-4 py-3 text-[15px] outline-none placeholder:text-grey-400 focus:border-ink"
      />
    </BottomSheet>
  );
}
