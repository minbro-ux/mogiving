import { createHash, randomBytes } from "crypto";
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { getContributionSummary } from "./contributionStore";
import { isClaimToken, nameKey, phoneDigits } from "./ownerClaim";
import { FEE_PERCENT, goalWithFee, storedFeePercent, voucherAmount } from "./fee";
import { FREE_FEE_SLOTS } from "./feePromo";
import { isGiftStatus } from "./giftStatus";
import { maxDeadline } from "./policy";
import { type SharePayload, adminExtra, publicPayload } from "./share";
import type { GiftStatus, ShippingAddress } from "./types";

/** goal은 integer 컬럼 */
const MAX_GOAL_COLUMN = 2_147_483_647;

/**
 * 짧은 공유 링크(/f/[shortId]) 저장소.
 * SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY가 있으면 Supabase mogiving_shares 테이블(서버 전용)을 쓰고,
 * 없으면 로컬 개발용 JSON 파일(.data/shares.json)로 대체한다.
 *
 * 저장 형태: payload 컬럼 = 공개 요약만, shipping 컬럼 = 주최자 배송지(비공개).
 * 조회는 payload 컬럼만 읽으므로 배송지는 공유 화면·API 응답으로 나갈 경로가 없다.
 */

/** 헷갈리는 문자(0/O, 1/l/I)를 뺀 base56 */
const ALPHABET = "23456789abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";
const ID_LENGTH = 7;
export const SHORT_ID_RE = new RegExp(`^[${ALPHABET}]{${ID_LENGTH}}$`);

const randomCode = (n: number) => Array.from(randomBytes(n), (b) => ALPHABET[b % ALPHABET.length]).join("");
const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

export type ShortLink = { id: string; key: string };

interface ShareStore {
  /** prev의 key가 맞으면 내용만 갱신하고 true. shipping이 없으면 기존 배송지는 그대로 둔다 */
  /** 저장된 수수료가 payload와 다르면(그 사이 운영자가 바꿈) 갱신하지 않고 false */
  update(prev: ShortLink, payload: SharePayload, shipping?: ShippingAddress): Promise<boolean>;
  /** 새 id로 저장. id가 이미 있으면 false (호출 측에서 다른 id로 재시도) */
  insert(id: string, keyHash: string, payload: SharePayload, shipping: ShippingAddress | undefined, goal: number | null): Promise<boolean>;
  /** 수수료 무료(payload.x.f = 0)로 저장된 선물 수. 자리 확인용이라 정해진 자리보다 하나 더 많은 데까지만 센다 */
  countFreeFee(): Promise<number>;
  /** 수수료를 바꿔 내용과 총액을 다시 쓴다. 모으는 중이고 모인 금액이 새 총액보다 적을 때만 (그 사이 바뀌었으면 false) */
  changeFee(id: string, payload: SharePayload, goal: number): Promise<boolean>;
  /** 공개 요약(payload 컬럼)만 읽는다 */
  get(id: string): Promise<SharePayload | null>;
  /** 주최자 비밀 key가 맞는지 */
  verifyKey(id: string, keyHash: string): Promise<boolean>;
  /** 관리자 페이지용 전체 목록 (배송지 포함, 최신 등록순) */
  list(): Promise<AdminShareRow[]>;
  /** 아직 접수되지 않았을 때만 배송지와 접수 시각을 저장한다 */
  /** keyHash가 null이면 key 조건 없이 (받는 사람 확인 토큰으로 이미 확인한 경우) */
  requestDelivery(id: string, keyHash: string | null, shipping: ShippingAddress): Promise<void>;
  /** 상품권 발송 완료 표시. 신청이 없으면 false, 이미 표시돼 있으면 그 시각 그대로 */
  markVoucherSent(id: string, sentAt: number): Promise<VoucherRequest | null>;
  getDelivery(id: string): Promise<StoredDelivery | null>;
  /** 기간이 끝난 미도달 선물을 모바일 상품권 전환 신청 상태(CONVERTED_VOUCHER)로 만든다 */
  convertVoucher(id: string, request: VoucherRequestInput): Promise<ConvertVoucherResult>;
  /** 운영 알림용: 운영자 전용 정보(x)가 담긴 payload와 수령인 배송지 */
  getOps(id: string): Promise<{ payload: SharePayload; shipping: ShippingAddress | null } | null>;
  /** 기간이 끝난 ACTIVE 미도달 선물을 PENDING_CHOICE로 바꾸고 바뀐 id를 돌려준다 */
  markPendingChoice(nowMs: number, limit: number): Promise<string[]>;
}

/** 수령인이 입력하는 모바일 상품권 전환 정보 */
export type VoucherRequestInput = { type: string; name: string; phone: string };
/** 저장된 전환 신청. amount = 적립 금액에서 수수료를 뺀 원가 상당액을 1,000원 단위로 내린 금액 (lib/fee voucherAmount) */
export type VoucherRequest = VoucherRequestInput & { amount: number; collected: number; requestedAt: number; /** 운영자가 /admin에서 발송 완료로 바꾼 시각 */ sentAt?: number };

/** converted: 이번에 신청됨 · already: 이미 신청됨 · unavailable: 기간 종료 전이거나 완성·적립 0원 · not_found: 선물 없음 */
export type ConvertVoucherResult = { result: "converted" | "already"; request: VoucherRequest } | { result: "unavailable" | "not_found" };

export type StoredDelivery = { requestedAt: number; shipping: ShippingAddress | null };

/** 관리자 페이지 전용 행. 서버에서만 만들고 /admin 화면·CSV로만 내보낸다 */
export type AdminShareRow = {
  id: string;
  createdAt: string;
  updatedAt: string;
  payload: SharePayload;
  shipping: ShippingAddress | null;
  /** 주최자가 배송을 접수한 시각 (없으면 미접수) */
  deliveryRequestedAt: string | null;
  /** 저장된 공동 선물 상태 (로컬 저장소에는 없음) */
  giftStatus: GiftStatus | null;
  /** 모바일 상품권 전환 신청 */
  voucher: VoucherRequest | null;
};

/* ------------------------------ Supabase (배포용) ------------------------------ */

const TABLE = "mogiving_shares";

function supabaseStore(url: string, serviceKey: string): ShareStore {
  const endpoint = `${url.replace(/\/$/, "")}/rest/v1/${TABLE}`;
  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" };
  // Next 서버 컴포넌트의 fetch 캐시를 끄고 항상 최신 완성도을 읽는다
  const call = (query: string, init: RequestInit) => fetch(`${endpoint}${query}`, { ...init, headers: { ...headers, ...init.headers }, cache: "no-store" });
  const rpc = (fn: string, args: Record<string, unknown>) =>
    fetch(`${url.replace(/\/$/, "")}/rest/v1/rpc/${fn}`, { method: "POST", headers, body: JSON.stringify(args), cache: "no-store" });

  return {
    async update(prev, payload, shipping) {
      const res = await call(`?id=eq.${encodeURIComponent(prev.id)}&key_hash=eq.${hashKey(prev.key)}&payload->x->>f=${payload.x?.f === 0 ? "eq.0" : "is.null"}&select=id`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ payload, ...(shipping ? { shipping } : {}), updated_at: new Date().toISOString() }),
      });
      if (!res.ok) throw new Error(`supabase update ${res.status}`);
      return ((await res.json()) as unknown[]).length > 0;
    },
    async insert(id, keyHash, payload, shipping, goal) {
      const res = await call("", {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ id, key_hash: keyHash, payload, shipping: shipping ?? null, goal }),
      });
      if (res.status === 409) return false;
      if (!res.ok) throw new Error(`supabase insert ${res.status}`);
      return true;
    },
    async countFreeFee() {
      const res = await call(`?payload->x->>f=eq.0&select=id&limit=${FREE_FEE_SLOTS + 1}`, { method: "GET" });
      if (!res.ok) throw new Error(`supabase countFreeFee ${res.status}`);
      return ((await res.json()) as unknown[]).length;
    },
    async changeFee(id, payload, goal) {
      const was = payload.x?.f === 0 ? "is.null" : "eq.0";
      const res = await call(`?id=eq.${encodeURIComponent(id)}&gift_status=eq.ACTIVE&collected_amount=lt.${goal}&payload->x->>f=${was}&select=id`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ payload, goal, updated_at: new Date().toISOString() }),
      });
      if (!res.ok) throw new Error(`supabase changeFee ${res.status}`);
      return ((await res.json()) as unknown[]).length > 0;
    },
    async get(id) {
      const res = await call(`?id=eq.${encodeURIComponent(id)}&select=payload`, { method: "GET" });
      if (!res.ok) throw new Error(`supabase get ${res.status}`);
      const rows = (await res.json()) as { payload: SharePayload }[];
      return rows[0]?.payload ?? null;
    },
    async verifyKey(id, keyHash) {
      const res = await call(`?id=eq.${encodeURIComponent(id)}&key_hash=eq.${keyHash}&select=id`, { method: "GET" });
      if (!res.ok) throw new Error(`supabase verifyKey ${res.status}`);
      return ((await res.json()) as unknown[]).length > 0;
    },
    async list() {
      // select=*: 참여 누적 컬럼(collected_amount)이 아직 없는 DB에서도 목록이 깨지지 않게
      const res = await call(`?select=*&order=created_at.desc&limit=1000`, { method: "GET" });
      if (!res.ok) throw new Error(`supabase list ${res.status}`);
      const rows = (await res.json()) as {
        id: string;
        payload: SharePayload;
        shipping: ShippingAddress | null;
        created_at: string;
        updated_at: string;
        goal?: number | null;
        collected_amount?: number;
        delivery_requested_at?: string | null;
        gift_status?: string;
        voucher_request?: VoucherRequest | null;
      }[];
      return rows.map((r) => ({
        id: r.id,
        // 현재 모인 금액은 주최자 화면 값(x.a)이 아니라 실제 결제 저장값(DB)을 쓴다
        payload:
          typeof r.collected_amount === "number" && r.payload.x
            ? { ...r.payload, x: { ...r.payload.x, g: r.goal ?? r.payload.x.g, a: r.collected_amount } }
            : r.payload,
        shipping: r.shipping,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        deliveryRequestedAt: r.delivery_requested_at ?? null,
        giftStatus: isGiftStatus(r.gift_status) ? r.gift_status : null,
        voucher: r.voucher_request ?? null,
      }));
    },
    async requestDelivery(id, keyHash, shipping) {
      const now = new Date().toISOString();
      const keyFilter = keyHash ? `&key_hash=eq.${keyHash}` : "";
      const res = await call(`?id=eq.${encodeURIComponent(id)}${keyFilter}&delivery_requested_at=is.null`, {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ shipping, delivery_requested_at: now, updated_at: now }),
      });
      if (!res.ok) throw new Error(`supabase requestDelivery ${res.status}`);
    },
    async getDelivery(id) {
      // select=*: 접수 컬럼을 추가하는 마이그레이션 적용 전에도 공동 선물 화면과 결제가 깨지지 않게
      const res = await call(`?id=eq.${encodeURIComponent(id)}&select=*`, { method: "GET" });
      if (!res.ok) throw new Error(`supabase getDelivery ${res.status}`);
      const r = ((await res.json()) as { shipping: ShippingAddress | null; delivery_requested_at?: string | null }[])[0];
      return r?.delivery_requested_at ? { requestedAt: Date.parse(r.delivery_requested_at), shipping: r.shipping } : null;
    },
    async convertVoucher(id, request) {
      const feePercent = storedFeePercent((await this.get(id))?.x?.f);
      // 행 잠금 아래에서 상태 확인과 신청 기록을 함께 한다 (차액 결제와 엇갈리지 않음)
      const res = await rpc("mogiving_convert_voucher", { p_share_id: id, p_fee_percent: feePercent, p_request: request });
      // 404 PGRST202: 함수 없음 → 마이그레이션(20261121000000_mogiving_gift_voucher_model.sql) 미적용
      if (!res.ok) throw new Error(`supabase rpc mogiving_convert_voucher ${res.status}`);
      const r = (await res.json()) as { result?: string; request?: VoucherRequest };
      if (r.result === "converted" && r.request) {
        // 마이그레이션(20261205000000) 적용 전의 DB 함수는 원 단위로 내림해 저장한다 → 1,000원 단위 금액으로 바로잡는다
        const amount = voucherAmount(r.request.collected, feePercent);
        if (r.request.amount === amount) return { result: "converted", request: r.request };
        const fixed = { ...r.request, amount };
        const up = await call(`?id=eq.${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: { Prefer: "return=minimal" },
          body: JSON.stringify({ voucher_request: fixed, updated_at: new Date().toISOString() }),
        });
        if (!up.ok) throw new Error(`supabase voucher amount fix ${up.status}`);
        return { result: "converted", request: fixed };
      }
      if (r.result === "already" && r.request) return { result: "already", request: r.request };
      if (r.result === "unavailable" || r.result === "not_found") return { result: r.result };
      throw new Error(`supabase rpc mogiving_convert_voucher unexpected ${String(r.result).slice(0, 40)}`);
    },
    async markVoucherSent(id, sentAt) {
      const res = await call(`?id=eq.${encodeURIComponent(id)}&select=voucher_request`, { method: "GET" });
      if (!res.ok) throw new Error(`supabase markVoucherSent get ${res.status}`);
      const cur = ((await res.json()) as { voucher_request: VoucherRequest | null }[])[0]?.voucher_request;
      if (!cur) return null;
      if (cur.sentAt) return cur;
      const next = { ...cur, sentAt };
      // 아직 발송 표시가 없을 때만 바꾼다 (두 번 눌러도 처음 시각 유지)
      const up = await call(`?id=eq.${encodeURIComponent(id)}&voucher_request->>sentAt=is.null`, {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ voucher_request: next, updated_at: new Date().toISOString() }),
      });
      if (!up.ok) throw new Error(`supabase markVoucherSent ${up.status}`);
      return next;
    },
    async getOps(id) {
      const res = await call(`?id=eq.${encodeURIComponent(id)}&select=payload,shipping,goal,collected_amount`, { method: "GET" });
      if (!res.ok) throw new Error(`supabase getOps ${res.status}`);
      const r = ((await res.json()) as { payload: SharePayload; shipping: ShippingAddress | null; goal: number | null; collected_amount: number }[])[0];
      if (!r) return null;
      return { payload: r.payload.x ? { ...r.payload, x: { ...r.payload.x, g: r.goal ?? r.payload.x.g, a: r.collected_amount } } : r.payload, shipping: r.shipping };
    },
    async markPendingChoice(nowMs, limit) {
      const res = await rpc("mogiving_mark_pending_choice", { p_now_ms: nowMs, p_limit: limit });
      if (!res.ok) throw new Error(`supabase rpc mogiving_mark_pending_choice ${res.status}`);
      return ((await res.json()) as { share_id: string }[]).map((r) => r.share_id);
    },
  };
}

/* ------------------------------ 로컬 파일 (개발용) ------------------------------ */

type FileEntry = { keyHash: string; payload: SharePayload; shipping?: ShippingAddress; createdAt?: number; updatedAt: number; deliveryRequestedAt?: number; voucher?: VoucherRequest };

function fileStore(): ShareStore {
  const file = path.join(process.env.SHARE_STORE_DIR ?? path.join(process.cwd(), ".data"), "shares.json");
  // 개발 서버는 라우트·페이지가 모듈을 따로 들고 있을 수 있어 메모리 캐시 없이 매번 파일을 읽는다
  const load = async (): Promise<Record<string, FileEntry>> => {
    try {
      return JSON.parse(await readFile(file, "utf8"));
    } catch {
      return {};
    }
  };
  const save = async (store: Record<string, FileEntry>) => {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(store));
  };
  return {
    async update(prev, payload, shipping) {
      const store = await load();
      const e = store[prev.id];
      if (!e || e.keyHash !== hashKey(prev.key) || e.payload.x?.f !== payload.x?.f) return false;
      store[prev.id] = { ...e, payload, shipping: shipping ?? e.shipping, updatedAt: Date.now() };
      await save(store);
      return true;
    },
    async insert(id, keyHash, payload, shipping) {
      const store = await load();
      if (store[id]) return false;
      store[id] = { keyHash, payload, shipping, createdAt: Date.now(), updatedAt: Date.now() };
      await save(store);
      return true;
    },
    async countFreeFee() {
      return Object.values(await load()).filter((e) => e.payload.x?.f === 0).length;
    },
    async changeFee(id, payload) {
      const store = await load();
      if (!store[id] || store[id].payload.x?.f === payload.x?.f) return false;
      store[id] = { ...store[id], payload, updatedAt: Date.now() };
      await save(store);
      return true;
    },
    async get(id) {
      return (await load())[id]?.payload ?? null;
    },
    async verifyKey(id, keyHash) {
      return (await load())[id]?.keyHash === keyHash;
    },
    async list() {
      return Object.entries(await load())
        .map(([id, e]) => ({
          id,
          payload: e.payload,
          shipping: e.shipping ?? null,
          createdAt: new Date(e.createdAt ?? e.updatedAt).toISOString(),
          updatedAt: new Date(e.updatedAt).toISOString(),
          deliveryRequestedAt: e.deliveryRequestedAt ? new Date(e.deliveryRequestedAt).toISOString() : null,
          giftStatus: null,
          voucher: e.voucher ?? null,
        }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    async requestDelivery(id, keyHash, shipping) {
      const store = await load();
      const e = store[id];
      if (!e || (keyHash && e.keyHash !== keyHash) || e.deliveryRequestedAt) return;
      store[id] = { ...e, shipping, deliveryRequestedAt: Date.now(), updatedAt: Date.now() };
      await save(store);
    },
    async getDelivery(id) {
      const e = (await load())[id];
      return e?.deliveryRequestedAt ? { requestedAt: e.deliveryRequestedAt, shipping: e.shipping ?? null } : null;
    },
    async convertVoucher(id, request) {
      const store = await load();
      const e = store[id];
      if (!e) return { result: "not_found" };
      if (e.voucher) return { result: "already", request: e.voucher };
      const goal = e.payload.x?.g || e.payload.p.price;
      const collected = (await getContributionSummary(id))?.collected ?? 0;
      const amount = voucherAmount(collected, storedFeePercent(e.payload.x?.f));
      if (e.deliveryRequestedAt || amount <= 0 || collected >= goal || e.payload.d > Date.now()) return { result: "unavailable" };
      const voucher: VoucherRequest = { ...request, amount, collected, requestedAt: Date.now() };
      store[id] = { ...e, voucher, updatedAt: Date.now() };
      await save(store);
      return { result: "converted", request: voucher };
    },
    async markVoucherSent(id, sentAt) {
      const store = await load();
      const e = store[id];
      if (!e?.voucher) return null;
      if (e.voucher.sentAt) return e.voucher;
      const voucher = { ...e.voucher, sentAt };
      store[id] = { ...e, voucher, updatedAt: Date.now() };
      await save(store);
      return voucher;
    },
    async getOps(id) {
      const e = (await load())[id];
      if (!e) return null;
      const collected = (await getContributionSummary(id))?.collected;
      return { payload: e.payload.x && collected !== undefined ? { ...e.payload, x: { ...e.payload.x, a: collected } } : e.payload, shipping: e.shipping ?? null };
    },
    // 로컬 저장소는 상태를 저장하지 않고 마감일로 계산한다
    markPendingChoice: async () => [],
  };
}

const store: ShareStore =
  process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
    ? supabaseStore(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)
    : fileStore();

/** 동시에 들어온 저장 요청이 서로 덮어쓰지 않도록 한 줄로 세운다 (파일 저장소용, Supabase에도 무해) */
let queue: Promise<unknown> = Promise.resolve();
function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

/**
 * 공동 선물 요약을 저장하고 짧은 id를 돌려준다.
 * prev(id + 비밀 key)가 맞으면 같은 id의 내용(완성도 등)만 갱신해 링크가 바뀌지 않게 한다.
 * 새 링크는 항상 기본 수수료로 만든다. 선착순 무료는 운영자가 인스타 DM 인증을 확인한 뒤 applyFreeFee로 바꾼다.
 */
export function saveShare(
  payload: SharePayload,
  prev?: ShortLink,
  shipping?: ShippingAddress,
): Promise<ShortLink & { created?: true; feePercent: number; goal: number }> {
  // payload 컬럼에는 공개 필드 + 운영자 전용 정보(x)만 (그 밖에 클라이언트가 끼워 넣은 값은 화이트리스트로 걸러짐).
  // x는 읽을 때 publicPayload에서 다시 빠지므로 공유 화면에는 나가지 않는다
  // 목표 금액은 클라이언트가 보낸 값을 믿지 않고 서버에서 선물 원가로 다시 계산한다
  const price = Math.round(payload.p.price);
  const withFee = (feePercent: number) => {
    const goal = goalWithFee(price, feePercent);
    const pub: SharePayload = { ...publicPayload(payload), x: { ...(adminExtra(payload) ?? { a: 0 }), g: goal, ...(feePercent === 0 ? { f: 0 as const } : {}) } };
    return { pub, goal, feePercent, goalColumn: goal > 0 && goal <= MAX_GOAL_COLUMN ? goal : null };
  };
  return exclusive(async () => {
    // 갱신은 완성도 등 요약만 바꾼다. goal 컬럼은 개설 시 정한 값을 유지한다
    if (prev && SHORT_ID_RE.test(prev.id)) {
      // 배송 접수 뒤에는 화면에 남아 있던 예전 배송지가 접수한 배송지를 덮어쓰지 않게 한다
      const keepShipping = shipping && (await store.getDelivery(prev.id));
      // 마감일은 만들 때 정한 값을 유지한다. 바꿀 수 있으면 수령 방식 선택 시점을 마음대로 미룰 수 있다
      // 수수료도 저장된 값을 유지한다. 읽고 쓰는 사이에 운영자가 무료로 바꿨다면 한 번 더 읽어서 쓴다
      for (let attempt = 0; attempt < 2; attempt++) {
        const stored = await store.get(prev.id);
        const { pub, goal, feePercent } = withFee(storedFeePercent(stored?.x?.f));
        if (await store.update(prev, stored ? { ...pub, d: stored.d } : pub, keepShipping ? undefined : shipping)) return { id: prev.id, key: prev.key, feePercent, goal };
      }
    }
    // 마감일이 멀수록 수령 방식 선택이 늦어지므로 만들 때 상한을 넘지 못하게 한다
    const d = Math.min(payload.d, maxDeadline());
    const made = withFee(FEE_PERCENT);
    const key = randomCode(24);
    for (let attempt = 0; attempt < 5; attempt++) {
      const id = randomCode(ID_LENGTH);
      if (await store.insert(id, hashKey(key), { ...made.pub, d }, shipping, made.goalColumn)) return { id, key, created: true as const, feePercent: made.feePercent, goal: made.goal };
    }
    throw new Error("could not allocate short id");
  });
}

/** 남은 선착순 수수료 무료 자리. 확인하지 못하면 0 (행사 안내를 숨긴다) */
export async function freeFeeSlotsLeft(): Promise<number> {
  if (FREE_FEE_SLOTS <= 0) return 0;
  try {
    return Math.max(0, FREE_FEE_SLOTS - (await store.countFreeFee()));
  } catch (e) {
    console.error("[shareStore] 수수료 무료 자리 확인 실패", { error: e instanceof Error ? e.message : String(e) });
    return 0;
  }
}

/** 운영자가 붙여넣은 글(공유 링크, /f/코드, 코드만)에서 선물 id를 찾는다 */
export function shareIdFromText(text: string): string | null {
  const t = text.trim();
  const id = /\/f\/([0-9A-Za-z]+)/.exec(t)?.[1] ?? t;
  return SHORT_ID_RE.test(id) ? id : null;
}

/** applied·canceled: 바꿈 · already: 이미 그 상태 · full: 자리 없음 · closed: 모으는 중이 아니거나 이미 선물 금액만큼 모임 · not_found */
export type FreeFeeResult = "applied" | "canceled" | "already" | "full" | "closed" | "not_found";

/** 선물의 수수료를 바꾼 내용. 총액은 선물 금액에서 다시 계산한다 */
const payloadWithFee = (p: SharePayload, feePercent: number): { payload: SharePayload; goal: number } => {
  const goal = goalWithFee(Math.round(p.p.price), feePercent);
  const { f: _, ...x } = p.x ?? { g: goal, a: 0 };
  return { goal, payload: { ...p, x: { ...x, g: goal, ...(feePercent === 0 ? { f: 0 as const } : {}) } } };
};

async function changeFee(id: string, feePercent: number): Promise<"ok" | "already" | "closed" | "not_found"> {
  const stored = await store.get(id);
  const summary = stored && (await getContributionSummary(id));
  if (!stored || !summary) return "not_found";
  if (storedFeePercent(stored.x?.f) === feePercent) return "already";
  const { payload, goal } = payloadWithFee(stored, feePercent);
  if ((summary.status ?? "ACTIVE") !== "ACTIVE" || stored.d <= Date.now() || goal <= 0 || goal > MAX_GOAL_COLUMN || summary.collected >= goal) return "closed";
  return (await store.changeFee(id, payload, goal)) ? "ok" : "closed";
}

/** /admin: 인스타 DM으로 인증한 선물의 수수료를 무료로 바꾼다. 정해진 자리를 넘으면 되돌린다 */
export function applyFreeFee(id: string): Promise<FreeFeeResult> {
  return exclusive(async () => {
    if ((await store.get(id))?.x?.f === 0) return "already";
    if (FREE_FEE_SLOTS - (await store.countFreeFee()) <= 0) return "full";
    const r = await changeFee(id, 0);
    if (r !== "ok") return r;
    // 동시에 누른 경우까지 막는다. 방금 바꾼 것도 안 잡히면(0) 세기가 잘못된 것이므로 되돌린다
    const used = await store.countFreeFee().catch(() => Infinity);
    if (used >= 1 && used <= FREE_FEE_SLOTS) return "applied";
    if ((await changeFee(id, FEE_PERCENT)) !== "ok") throw new Error("free fee rollback failed");
    return "full";
  });
}

/** /admin: 잘못 적용한 무료를 기본 수수료로 되돌린다 */
export function cancelFreeFee(id: string): Promise<FreeFeeResult> {
  return exclusive(async () => {
    const r = await changeFee(id, FEE_PERCENT);
    return r === "ok" ? "canceled" : r;
  });
}

/** 공개 요약만 돌려준다. 배송지는 절대 포함되지 않는다 */
export async function getShare(id: string): Promise<SharePayload | null> {
  if (!SHORT_ID_RE.test(id)) return null;
  try {
    const stored = await store.get(id);
    return stored ? publicPayload(stored) : null;
  } catch {
    return null;
  }
}

/** 주최자 비밀 key 확인. 저장소 오류는 호출한 쪽에서 처리한다 (권한 없음과 구분) */
export async function verifyShareKey(id: string, key: string): Promise<boolean> {
  if (!SHORT_ID_RE.test(id) || !key || key.length > 200) return false;
  // 다른 기기에서 연락처로 확인받은 토큰: 선물이 있으면 원래 key와 같게 본다
  if (isClaimToken(id, key)) return (await store.get(id)) !== null;
  return store.verifyKey(id, hashKey(key));
}

/** 받는 사람 연락처 확인 결과 */
export type OwnerContactCheck = "ok" | "not_found" | "no_contact" | "mismatch";

/**
 * 선물을 만들 때 입력한 배송지의 받는 분 이름·휴대폰 번호와 맞는지 (다른 기기에서 받는 사람 화면 열기).
 * 배송지를 입력하지 않고 만든 선물은 no_contact (수령 코드로만 열 수 있다)
 */
export async function checkOwnerContact(id: string, name: string, phone: string): Promise<OwnerContactCheck> {
  if (!SHORT_ID_RE.test(id)) return "not_found";
  const ops = await store.getOps(id);
  if (!ops) return "not_found";
  const s = ops.shipping;
  const savedPhone = s ? phoneDigits(s.phone ?? "") : "";
  if (!s || savedPhone.length < 9 || !nameKey(s.name ?? "")) return "no_contact";
  return savedPhone === phoneDigits(phone) && nameKey(s.name) === nameKey(name) ? "ok" : "mismatch";
}

/** /admin: 모바일 상품권 발송 완료 표시. 신청이 없으면 null */
export function markVoucherSent(id: string) {
  if (!SHORT_ID_RE.test(id)) return Promise.resolve(null);
  return exclusive(() => store.markVoucherSent(id, Date.now()));
}

/** 배송 접수를 저장한다. 주최자 key 확인은 호출하는 쪽에서 먼저 한다 */
export function requestDelivery(id: string, key: string, shipping: ShippingAddress) {
  const { name, phone, zonecode, address, detail, memo } = shipping;
  return exclusive(() => store.requestDelivery(id, isClaimToken(id, key) ? null : hashKey(key), { name, phone, ...(zonecode ? { zonecode } : {}), address, detail, ...(memo ? { memo } : {}) }));
}

/** 배송 접수 기록. 배송지가 들어 있으므로 주최자가 아니면 호출한 쪽에서 빼고 내보낸다 */
export function getDelivery(id: string) {
  return store.getDelivery(id);
}

/** 모바일 상품권 전환 신청. 수령인 key 확인은 호출하는 쪽에서 먼저 한다 */
export function convertShareVoucher(id: string, request: VoucherRequestInput) {
  return exclusive(() => store.convertVoucher(id, request));
}

/** 운영 알림용 정보 (원본 상품 링크·수령인 배송지 포함). 서버 안에서만 쓰고 응답으로 내보내지 않는다 */
export async function getShareForOps(id: string) {
  if (!SHORT_ID_RE.test(id)) return null;
  return store.getOps(id);
}

/** 기간이 끝난 미도달 선물을 수령 방식 선택 대기(PENDING_CHOICE)로 바꾼다 */
export function markExpiredPendingChoice(nowMs: number, limit: number) {
  return store.markPendingChoice(nowMs, limit);
}

/** 관리자 페이지 전용: 배송지까지 포함한 전체 목록 (최신 등록순). 반드시 관리자 인증 뒤에만 호출할 것 */
export function listSharesForAdmin(): Promise<AdminShareRow[]> {
  return store.list();
}
