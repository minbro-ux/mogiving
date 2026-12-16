"use client";

import { useEffect, useState } from "react";
import { Download, Share2 } from "lucide-react";
import { CARD_H, CARD_W, giftCard, renderGiftCard } from "@/lib/giftCard";
import type { Funding } from "@/lib/types";
import { BottomSheet, Button, Spinner, Switch } from "./ui";

type Rendered = { file: File; dataUrl: string };

/**
 * 선물 인증 카드: 이미지를 그려서 보여주고 실제로 공유·저장한다.
 * 공유 창은 버튼을 누른 순간에만 열 수 있으므로 이미지는 미리 만들어 둔다
 */
export function GiftCardSheet({ open, funding, onClose, onToast }: { open: boolean; funding: Funding; onClose: () => void; onToast: (msg: string) => void }) {
  const [showNames, setShowNames] = useState(false);
  const [image, setImage] = useState<Rendered | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // 15초마다 오는 동기화로 funding이 새 객체가 돼도, 카드 내용이 같으면 다시 그리지 않는다
  const cardKey = open ? JSON.stringify(giftCard(funding, showNames)) : null;
  useEffect(() => {
    if (!cardKey) return;
    let cancelled = false;
    setImage(null);
    setFailed(false);
    renderGiftCard(JSON.parse(cardKey))
      .then(({ blob, dataUrl }) => {
        if (!cancelled) setImage({ file: new File([blob], "mogiving-card.png", { type: "image/png" }), dataUrl });
      })
      .catch((e) => {
        console.error("[mogiving] 인증 카드 만들기 실패", e);
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [cardKey, attempt]);

  const canShare = !!image && typeof navigator.share === "function" && !!navigator.canShare?.({ files: [image.file] });

  const share = async () => {
    if (!image) return;
    try {
      await navigator.share({ files: [image.file] });
    } catch (e) {
      // 공유 창을 그냥 닫은 경우는 알리지 않는다
      if (e instanceof DOMException && e.name === "AbortError") return;
      onToast("공유 창을 열지 못했어요. 카드를 길게 눌러 저장해 주세요");
    }
  };

  const save = () => {
    if (!image) return;
    const url = URL.createObjectURL(image.file);
    const a = document.createElement("a");
    a.href = url;
    a.download = image.file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    // 카카오톡 등 앱 안 브라우저는 다운로드를 막기도 하고, 성공 여부를 알 수 없어 완료됐다고 단정하지 않는다
    onToast("저장이 안 되면 카드를 길게 눌러 주세요");
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="선물 인증 카드"
      description="같이 채워 준 친구들에게 보여 주세요"
      footer={
        <div className="flex gap-2">
          <Button variant={canShare ? "secondary" : "primary"} disabled={!image} onClick={save}>
            <Download size={19} /> 이미지 저장
          </Button>
          {canShare && (
            <Button onClick={share}>
              <Share2 size={19} /> 공유하기
            </Button>
          )}
        </div>
      }
    >
      <div className="mx-auto mt-4 w-[62%] overflow-hidden rounded-[20px] bg-ink" style={{ aspectRatio: `${CARD_W} / ${CARD_H}` }}>
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image.dataUrl} alt={`${funding.title} 선물 인증 카드`} className="block h-full w-full" />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center text-[13px] text-white/70" role="status">
            {failed ? (
              <>
                카드를 만들지 못했어요
                <button onClick={() => setAttempt((n) => n + 1)} className="rounded-full bg-point px-4 py-2 font-bold text-on-point">
                  다시 만들기
                </button>
              </>
            ) : (
              <>
                <Spinner /> 카드를 만들고 있어요
              </>
            )}
          </div>
        )}
      </div>
      <p className="mt-3 text-center text-[12px] text-grey-500">카드를 길게 눌러도 저장할 수 있어요</p>

      <div className="mb-2 mt-4 flex items-center justify-between gap-3 rounded-2xl bg-grey-50 px-4 py-3">
        <div>
          <p className="text-[14px] font-bold text-ink">친구 이름 넣기</p>
          <p className="mt-0.5 text-[12px] text-grey-500">누가 얼마 보냈는지는 카드에 나오지 않아요</p>
        </div>
        <Switch checked={showNames} onChange={setShowNames} />
      </div>
    </BottomSheet>
  );
}
