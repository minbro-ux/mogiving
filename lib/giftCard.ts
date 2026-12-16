import { TOPUP_LABEL } from "./contribute";
import { kstDate } from "./format";
import { pieceInfo } from "./pieces";
import type { Funding } from "./types";

/**
 * 선물 인증 카드 (SNS 공유용 이미지, 1080x1920 스토리 비율).
 * 친구별 금액은 받는 사람만 볼 수 있다고 약속했으므로, 카드에는 금액·비율은 물론 이를 짐작할 수 있는 정보(금액 순서·칸 크기)도 넣지 않는다.
 * 친구 이름은 받는 사람이 직접 켰을 때만 넣는다
 */
export const CARD_W = 1080;
export const CARD_H = 1920;
const PAD = 90;
const INK = "#111111";
const POINT = "#FFD600";
const SANS = '"Pretendard Variable", Pretendard, system-ui, sans-serif';
const DISPLAY = `Archivo, ${SANS}`;

export type GiftCard = {
  /** [흰색 첫 줄, 노란색 둘째 줄] */
  headline: [string, string];
  title: string;
  productName: string;
  imageUrl?: string;
  emoji: string;
  curated: boolean;
  pieces: number;
  /** 보낸 순서대로. 이름을 끄면 비어 있다 */
  names: string[];
  date: string;
};

export function giftCard(f: Funding, showNames: boolean, now = Date.now()): GiftCard {
  // 받는 사람이 직접 낸 차액은 친구 수에 넣지 않는다
  const names = [...new Set([...f.participants].sort((a, b) => a.createdAt - b.createdAt).map((p) => p.nickname).filter((n) => n !== TOPUP_LABEL))];
  return {
    headline: names.length ? [`친구 ${names.length}명이`, "한 조각씩 채웠어요"] : ["갖고 싶던 선물,", "드디어 받아요"],
    title: f.title,
    productName: f.product.name,
    imageUrl: f.product.imageUrl,
    emoji: f.product.emoji,
    curated: !!f.product.curated,
    pieces: pieceInfo(f.goal, f.goal, f.product.pieceUnit).total,
    names: showNames ? names : [],
    date: kstDate(now),
  };
}

/** 우리 서버에 올린 사진은 도메인(www 유무)이 달라도 같은 출처 주소로 바꿔야 이미지로 저장할 수 있다 */
export function cardImageSrc(url: string) {
  const m = /^https?:\/\/(?:www\.)?mogiving\.app(\/api\/image\/.+)$/i.exec(url);
  return m ? m[1] : url;
}

/** 다른 사이트 사진이 저장을 막아 두었거나 응답이 없으면 null (이모지로 대신 그린다) */
function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => resolve(null), 8000);
    const done = (v: HTMLImageElement | null) => {
      clearTimeout(timer);
      resolve(v);
    };
    img.crossOrigin = "anonymous";
    img.referrerPolicy = "no-referrer";
    img.onload = () => done(img);
    img.onerror = () => done(null);
    img.src = cardImageSrc(url);
  });
}

/** 폭을 넘으면 끝을 …로 줄인다 */
function fit(ctx: CanvasRenderingContext2D, text: string, max: number) {
  if (ctx.measureText(text).width <= max) return text;
  const chars = [...text];
  while (chars.length && ctx.measureText(`${chars.join("")}…`).width > max) chars.pop();
  return `${chars.join("").trimEnd()}…`;
}

/** 이름을 한 줄에 들어가는 만큼 넣고 나머지는 "외 N명" */
function namesLine(ctx: CanvasRenderingContext2D, names: string[], max: number) {
  for (let n = names.length; n > 1; n--) {
    const line = names.slice(0, n).join(" · ") + (n < names.length ? ` 외 ${names.length - n}명` : "");
    if (ctx.measureText(line).width <= max) return line;
  }
  return fit(ctx, names[0], max - 160) + (names.length > 1 ? ` 외 ${names.length - 1}명` : "");
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** 카드를 PNG로 그린다. 브라우저 전용 */
export async function renderGiftCard(card: GiftCard): Promise<{ blob: Blob; dataUrl: string }> {
  const text = [...card.headline, card.title, card.productName, ...card.names, card.date, "조각 선물외명·…"].join("");
  const [img] = await Promise.all([
    card.imageUrl ? loadImage(card.imageUrl) : null,
    // 글꼴이 늦거나 막혀도 기본 글꼴로 그린다
    Promise.race([
      Promise.allSettled([800, 600].map((w) => document.fonts.load(`${w} 40px "Pretendard Variable"`, text)).concat(document.fonts.load("900 40px Archivo", "mogivingWISHLIST.app0123456789"))),
      new Promise((r) => setTimeout(r, 4000)),
    ]),
  ]);

  const canvas = document.createElement("canvas");
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas unavailable");
  const inner = CARD_W - PAD * 2;
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  ctx.textBaseline = "alphabetic";

  // 로고 (인스타 스토리 위쪽 프로필 영역을 피해 내려 둔다)
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `900 56px ${DISPLAY}`;
  ctx.fillText("mogiving", PAD, 290);
  const logoW = ctx.measureText("mogiving").width;
  ctx.font = `900 24px ${DISPLAY}`;
  const pillW = ctx.measureText("WISHLIST").width + 40;
  ctx.fillStyle = POINT;
  roundRect(ctx, PAD + logoW + 20, 250, pillW, 44, 22);
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.fillText("WISHLIST", PAD + logoW + 40, 281);

  // 제목
  ctx.font = `800 96px ${SANS}`;
  ctx.fillStyle = "#FFFFFF";
  ctx.fillText(fit(ctx, card.headline[0], inner), PAD, 430);
  ctx.fillStyle = POINT;
  ctx.fillText(fit(ctx, card.headline[1], inner), PAD, 550);

  // 상품 사진
  const box = { x: PAD, y: 620, w: inner, h: 660 };
  ctx.save();
  roundRect(ctx, box.x, box.y, box.w, box.h, 48);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.clip();
  if (img && img.naturalWidth && img.naturalHeight) {
    // 큐레이션 사진(흰 배경)은 여백을 두고 전체를, 직접 올린 사진은 칸을 꽉 채워 보여준다
    const room = card.curated ? 60 : 0;
    const sx = (box.w - room * 2) / img.naturalWidth;
    const sy = (box.h - room * 2) / img.naturalHeight;
    const s = card.curated ? Math.min(sx, sy) : Math.max(sx, sy);
    const w = img.naturalWidth * s;
    const h = img.naturalHeight * s;
    ctx.drawImage(img, box.x + (box.w - w) / 2, box.y + (box.h - h) / 2, w, h);
  } else {
    ctx.font = `300px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
    ctx.fillStyle = INK;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(card.emoji || "🎁", CARD_W / 2, box.y + box.h / 2);
  }
  ctx.restore();

  // 조각 수 스티커
  ctx.save();
  ctx.font = `800 36px ${SANS}`;
  const sticker = `${card.pieces}조각 선물`;
  const stickerW = ctx.measureText(sticker).width + 52;
  ctx.translate(box.x + 36, box.y + box.h - 104);
  ctx.rotate(-0.035);
  roundRect(ctx, 0, 0, stickerW, 68, 20);
  ctx.fillStyle = POINT;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.fillText(sticker, 26, 47);
  ctx.restore();

  // 선물 제목·상품명
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `800 48px ${SANS}`;
  ctx.fillText(fit(ctx, card.title, inner), PAD, 1366);
  ctx.fillStyle = "rgba(255,255,255,0.6)";
  ctx.font = `600 34px ${SANS}`;
  ctx.fillText(fit(ctx, card.productName, inner), PAD, 1418);

  // 채워진 조각. 누가 얼마 냈는지 드러나지 않게 모두 같은 크기
  const gap = 10;
  const cols = Math.min(25, card.pieces);
  const cell = Math.min(44, (inner - gap * (cols - 1)) / cols);
  ctx.fillStyle = POINT;
  for (let i = 0; i < card.pieces; i++) {
    roundRect(ctx, PAD + (i % cols) * (cell + gap), 1462 + Math.floor(i / cols) * (cell + gap), cell, cell, cell * 0.24);
    ctx.fill();
  }

  if (card.names.length) {
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `600 36px ${SANS}`;
    ctx.fillText(namesLine(ctx, card.names, inner), PAD, 1606);
  }

  // 아래쪽 (스토리 답장 영역을 피해 올려 둔다)
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.font = `600 30px ${SANS}`;
  ctx.fillText(card.date, PAD, 1680);
  ctx.textAlign = "right";
  ctx.fillStyle = POINT;
  ctx.font = `900 34px ${DISPLAY}`;
  ctx.fillText("mogiving.app", CARD_W - PAD, 1680);

  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), "image/png"));
  return { blob, dataUrl: canvas.toDataURL("image/png") };
}
