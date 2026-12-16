import { test } from "node:test";
import assert from "node:assert/strict";
import { cardImageSrc, giftCard } from "../lib/giftCard";
import type { Funding, Participant } from "../lib/types";

const p = (nickname: string, amount: number, createdAt: number): Participant => ({ id: `${nickname}${createdAt}`, nickname, message: "비밀 메시지", amount, createdAt }) as Participant;
const funding = (participants: Participant[]) =>
  ({ title: "예진의 생일 위시리스트", goal: 209_000, participants, product: { name: "에어팟", emoji: "🎧", price: 199_000, pieceUnit: 10_000 } }) as unknown as Funding;

test("카드에는 금액·비율·메시지가 들어가지 않고, 이름은 켰을 때만 보낸 순서로 들어간다", () => {
  const f = funding([p("민수", 139_000, 3), p("지영", 20_000, 1), p("하은", 50_000, 2)]);
  const off = giftCard(f, false, 0);
  assert.deepEqual(off.names, []);
  assert.equal(off.headline[0], "친구 3명이");
  assert.equal(off.pieces, 21);
  const on = giftCard(f, true, 0);
  assert.deepEqual(on.names, ["지영", "하은", "민수"]);
  assert.doesNotMatch(JSON.stringify(on), /139|20000|50000|209|%|비밀/);
});

test("받는 사람이 낸 차액은 친구 수에서 빼고, 같은 이름은 한 번만 센다", () => {
  const c = giftCard(funding([p("민수", 10_000, 1), p("민수", 10_000, 2), p("차액 결제", 189_000, 3)]), true, 0);
  assert.deepEqual(c.names, ["민수"]);
  assert.equal(c.headline[0], "친구 1명이");
  assert.equal(giftCard(funding([p("차액 결제", 209_000, 1)]), true, 0).headline[0], "갖고 싶던 선물,");
});

test("우리 서버 사진만 같은 출처 주소로 바꾼다", () => {
  assert.equal(cardImageSrc("https://mogiving.app/api/image/abc"), "/api/image/abc");
  assert.equal(cardImageSrc("https://www.mogiving.app/api/image/abc"), "/api/image/abc");
  assert.equal(cardImageSrc("https://example.com/api/image/abc"), "https://example.com/api/image/abc");
  assert.equal(cardImageSrc("/images/curated/c20.jpg"), "/images/curated/c20.jpg");
});
