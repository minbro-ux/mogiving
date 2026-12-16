import { randomUUID } from "crypto";
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { ContributeError, type ContributionSummary, type MyDepositResult, getContributionSummary, saveDepositContribution } from "./contributionStore";
import { isDepositCode, makeDepositCode } from "./depositCode";
import { goalWithFee } from "./fee";
import { giftStatusOf } from "./giftStatus";
import { getDelivery, getShare, verifyShareKey } from "./shareStore";

/**
 * 계좌송금 주문 저장소 — 서버 전용.
 * Supabase: mogiving_payment_orders (payment_method = 'transfer') + mogiving_confirm_deposit() 함수.
 * 환경변수가 없으면 로컬 개발용 JSON 파일(.data/deposit-orders.json)을 쓴다.
 *
 * issued(입금 코드 발급) → pending(보낸 사람이 송금 완료를 누름) → confirmed(운영자 입금 확인 → 조각 합산) | canceled
 * 입금이 확인되기 전에는 조각·롤링페이퍼에 반영되지 않는다.
 */

/** gift: 친구의 선물하기 · topup: 수령인의 차액 송금 */
export type OrderKind = "gift" | "topup";
export type DepositStatus = "issued" | "pending" | "confirmed" | "canceled";
export type RefundStatus = "none" | "required" | "done" | "failed";

export type DepositOrder = {
  orderId: string;
  shareId: string;
  kind: OrderKind;
  nickname: string;
  message: string;
  amount: number;
  depositCode: string;
  status: DepositStatus;
  createdAt: number;
  submittedAt: number | null;
  confirmedAt: number | null;
};

/** 관리자 입금 확인 목록 행 (선물 제목·받는 사람 포함) */
export type DepositAdminRow = DepositOrder & { recipient: string; title: string; productName: string; recordedAmount: number | null; refundAmount: number };

export type ConfirmResult = {
  shareId: string;
  kind: OrderKind;
  recordedAmount: number;
  /** 선물이 이미 다 채워졌거나 수령 방식이 정해져 반영하지 못한 금액 (운영자가 돌려줘야 함) */
  refundAmount: number;
  collected: number;
  goal: number | null;
  /** 이 입금으로 선물이 처음 100% 완성됐는지 */
  completedNow: boolean;
  /** 이미 확인된 주문을 다시 확인한 경우 */
  already: boolean;
};

export class PaymentStoreError extends Error {
  constructor(
    public code: string,
    public detail?: unknown,
  ) {
    super(code);
  }
}

type NewDeposit = Pick<DepositOrder, "orderId" | "shareId" | "kind" | "nickname" | "message" | "amount" | "depositCode">;

/** 운영자가 돌려줘야 하는 초과 입금 (선물이 먼저 완성되었거나 상품권으로 전환된 뒤 확인된 입금) */
export type RefundAttention = {
  orderId: string;
  shareId: string;
  depositCode: string | null;
  nickname: string;
  amount: number;
  refundAmount: number;
  refundStatus: "required" | "failed";
  updatedAt: string | null;
};

interface PaymentStore {
  create(order: NewDeposit): Promise<void>;
  /** 이 선물에 대한 내 주문들의 처리 결과 (주문 번호를 아는 보낸 사람용) */
  mine(shareId: string, orderIds: string[]): Promise<MyDepositResult[]>;
  get(orderId: string): Promise<DepositOrder | null>;
  /** issued → pending. 이미 pending이면 그대로 둔다 */
  submit(orderId: string): Promise<DepositOrder | null>;
  list(statuses: DepositStatus[], limit: number): Promise<DepositAdminRow[]>;
  confirm(orderId: string): Promise<ConfirmResult>;
  /** issued·pending만 취소된다 */
  cancel(orderId: string): Promise<void>;
  listRefundAttention(limit: number): Promise<RefundAttention[]>;
  markRefundDone(orderId: string): Promise<void>;
  /** 이 선물에 아직 처리되지 않은(issued·pending) 차액 송금 주문. 없으면 null */
  openTopup(shareId: string): Promise<DepositOrder | null>;
}

/* ------------------------------ Supabase (배포용) ------------------------------ */

type OrderRow = {
  order_id: string;
  share_id: string;
  kind?: OrderKind;
  nickname: string;
  message: string;
  amount: number;
  deposit_code: string | null;
  status: DepositStatus;
  created_at: string;
  submitted_at: string | null;
  confirmed_at: string | null;
  recorded_amount?: number | null;
  refund_amount?: number;
  mogiving_shares?: { payload?: { o?: string; t?: string; p?: { name?: string } } } | null;
};

const ms = (v: string | null | undefined) => (v ? Date.parse(v) : null);
const fromRow = (r: OrderRow): DepositOrder => ({
  orderId: r.order_id,
  shareId: r.share_id,
  kind: r.kind === "topup" ? "topup" : "gift",
  nickname: r.nickname,
  message: r.message,
  amount: r.amount,
  depositCode: r.deposit_code ?? "",
  status: r.status,
  createdAt: Date.parse(r.created_at),
  submittedAt: ms(r.submitted_at),
  confirmedAt: ms(r.confirmed_at),
});

function supabaseStore(url: string, serviceKey: string): PaymentStore {
  const base = `${url.replace(/\/$/, "")}/rest/v1`;
  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" };
  const call = (p: string, init: RequestInit = {}) => fetch(`${base}${p}`, { ...init, headers: { ...headers, ...init.headers }, cache: "no-store" });
  const order = (id: string) => `/mogiving_payment_orders?order_id=eq.${encodeURIComponent(id)}&payment_method=eq.transfer`;
  const COLS = "order_id,share_id,kind,nickname,message,amount,deposit_code,status,created_at,submitted_at,confirmed_at,recorded_amount,refund_amount";

  const fail = async (what: string, res: Response) => {
    const text = await res.text().catch(() => "");
    let detail: { code?: string; message?: string } = { message: text.slice(0, 500) };
    try {
      detail = JSON.parse(text) as { code?: string; message?: string };
    } catch {
      /* JSON이 아니면 원문 일부만 남긴다 */
    }
    // 23505: 확인 대기 중인 같은 입금 코드가 이미 있음 → 호출한 쪽이 코드를 바꿔 다시 시도한다
    if (detail.code === "23505") return new PaymentStoreError("code_conflict", { what, status: res.status, ...detail });
    return new PaymentStoreError("store_unavailable", { what, status: res.status, ...detail });
  };

  return {
    async create({ orderId, shareId, kind, nickname, message, amount, depositCode }) {
      const res = await call("/mogiving_payment_orders", {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ order_id: orderId, share_id: shareId, kind, nickname, message, amount, deposit_code: depositCode, payment_method: "transfer", status: "issued" }),
      });
      if (!res.ok) throw await fail("create", res);
    },

    async mine(shareId, orderIds) {
      if (!orderIds.length) return [];
      const res = await call(
        `/mogiving_payment_orders?share_id=eq.${encodeURIComponent(shareId)}&order_id=in.(${orderIds.join(",")})&payment_method=eq.transfer&select=order_id,status,contribution_id,recorded_amount,confirmed_at,refund_amount,refund_status`,
      );
      if (!res.ok) throw await fail("mine", res);
      const rows = (await res.json()) as {
        order_id: string;
        status: DepositStatus;
        contribution_id: string | null;
        recorded_amount: number | null;
        confirmed_at: string | null;
        refund_amount: number | null;
        refund_status: RefundStatus | null;
      }[];
      return rows.map((r) => ({
        orderId: r.order_id,
        status: r.status,
        contributionId: r.contribution_id,
        recordedAmount: r.recorded_amount ?? 0,
        confirmedAt: ms(r.confirmed_at),
        refundAmount: r.refund_amount ?? 0,
        refundStatus: r.refund_status ?? "none",
      }));
    },

    async get(orderId) {
      const res = await call(`${order(orderId)}&select=${COLS}`);
      if (!res.ok) throw await fail("get", res);
      const r = ((await res.json()) as OrderRow[])[0];
      return r ? fromRow(r) : null;
    },

    async submit(orderId) {
      const now = new Date().toISOString();
      const res = await call(`${order(orderId)}&status=eq.issued&select=${COLS}`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ status: "pending", submitted_at: now, updated_at: now }),
      });
      if (!res.ok) throw await fail("submit", res);
      const r = ((await res.json()) as OrderRow[])[0];
      return r ? fromRow(r) : this.get(orderId);
    },

    async list(statuses, limit) {
      const res = await call(
        `/mogiving_payment_orders?payment_method=eq.transfer&status=in.(${statuses.join(",")})&select=${COLS},mogiving_shares(payload)&order=created_at.desc&limit=${limit}`,
      );
      if (!res.ok) throw await fail("list", res);
      return ((await res.json()) as OrderRow[]).map((r) => {
        const p = r.mogiving_shares?.payload;
        return { ...fromRow(r), recipient: p?.o ?? "", title: p?.t ?? "", productName: p?.p?.name ?? "", recordedAmount: r.recorded_amount ?? null, refundAmount: r.refund_amount ?? 0 };
      });
    },

    async confirm(orderId) {
      const res = await call("/rpc/mogiving_confirm_deposit", { method: "POST", body: JSON.stringify({ p_order_id: orderId }) });
      if (!res.ok) {
        const err = await fail("confirm", res);
        const message = (err.detail as { message?: string }).message;
        if (message === "order_not_found" || message === "order_closed" || message === "not_transfer" || message === "share_not_found") throw new PaymentStoreError(message, err.detail);
        throw err;
      }
      const r = (
        (await res.json()) as {
          share_id: string;
          kind: OrderKind;
          recorded_amount: number;
          refund_amount: number;
          collected_amount: number;
          goal: number | null;
          completed_now: boolean;
          already_confirmed: boolean;
        }[]
      )[0];
      if (!r) throw new PaymentStoreError("store_unavailable", { what: "confirm returned no row" });
      return {
        shareId: r.share_id,
        kind: r.kind === "topup" ? "topup" : "gift",
        recordedAmount: r.recorded_amount ?? 0,
        refundAmount: r.refund_amount ?? 0,
        collected: r.collected_amount,
        goal: r.goal,
        completedNow: !!r.completed_now,
        already: !!r.already_confirmed,
      };
    },

    async cancel(orderId) {
      const now = new Date().toISOString();
      const res = await call(`${order(orderId)}&status=in.(issued,pending)`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ status: "canceled", updated_at: now }) });
      if (!res.ok) throw await fail("cancel", res);
    },

    async listRefundAttention(limit) {
      const res = await call(
        `/mogiving_payment_orders?refund_status=in.(required,failed)&select=order_id,share_id,deposit_code,nickname,amount,refund_amount,refund_status,updated_at&order=updated_at.asc&limit=${limit}`,
      );
      if (!res.ok) throw await fail("listRefundAttention", res);
      const rows = (await res.json()) as { order_id: string; share_id: string; deposit_code: string | null; nickname: string; amount: number; refund_amount: number; refund_status: RefundAttention["refundStatus"]; updated_at: string }[];
      return rows.map((r) => ({
        orderId: r.order_id,
        shareId: r.share_id,
        depositCode: r.deposit_code,
        nickname: r.nickname,
        amount: r.amount,
        refundAmount: r.refund_amount,
        refundStatus: r.refund_status,
        updatedAt: r.updated_at,
      }));
    },

    async markRefundDone(orderId) {
      const res = await call(`/mogiving_payment_orders?order_id=eq.${encodeURIComponent(orderId)}&refund_status=in.(required,failed)`, {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ refund_status: "done", updated_at: new Date().toISOString() }),
      });
      if (!res.ok) throw await fail("markRefundDone", res);
    },

    async openTopup(shareId) {
      const res = await call(`/mogiving_payment_orders?share_id=eq.${encodeURIComponent(shareId)}&kind=eq.topup&payment_method=eq.transfer&status=in.(issued,pending)&select=${COLS}&order=created_at.desc&limit=1`);
      if (!res.ok) throw await fail("openTopup", res);
      const r = ((await res.json()) as OrderRow[])[0];
      return r ? fromRow(r) : null;
    },
  };
}

/* ------------------------------ 로컬 파일 (개발용) ------------------------------ */

type FileOrder = DepositOrder & { contributionId?: string; recordedAmount?: number; refundAmount?: number; refundStatus?: RefundStatus; updatedAt?: number };

function fileStore(): PaymentStore {
  const file = path.join(process.env.SHARE_STORE_DIR ?? path.join(process.cwd(), ".data"), "deposit-orders.json");
  const load = async (): Promise<Record<string, FileOrder>> => {
    try {
      return JSON.parse(await readFile(file, "utf8")) as Record<string, FileOrder>;
    } catch {
      return {};
    }
  };
  const save = async (all: Record<string, FileOrder>) => {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(all));
  };
  // Supabase의 행 잠금을 대신해 주문 처리를 한 줄로 세운다
  let queue: Promise<unknown> = Promise.resolve();
  const exclusive = <T,>(fn: () => Promise<T>): Promise<T> => {
    const run = queue.then(fn, fn);
    queue = run.catch(() => undefined);
    return run;
  };
  const open = (o: FileOrder) => o.status === "issued" || o.status === "pending";

  return {
    create: (o) =>
      exclusive(async () => {
        const all = await load();
        if (Object.values(all).some((x) => open(x) && x.depositCode === o.depositCode)) throw new PaymentStoreError("code_conflict");
        all[o.orderId] = { ...o, status: "issued", createdAt: Date.now(), submittedAt: null, confirmedAt: null };
        await save(all);
      }),
    mine: async (shareId, orderIds) =>
      Object.values(await load())
        .filter((o) => o.shareId === shareId && orderIds.includes(o.orderId))
        .map((o) => ({
          orderId: o.orderId,
          status: o.status,
          contributionId: o.contributionId ?? null,
          recordedAmount: o.recordedAmount ?? 0,
          confirmedAt: o.confirmedAt,
          refundAmount: o.refundAmount ?? 0,
          refundStatus: o.refundStatus ?? "none",
        })),
    get: async (orderId) => (await load())[orderId] ?? null,
    submit: (orderId) =>
      exclusive(async () => {
        const all = await load();
        const o = all[orderId];
        if (!o) return null;
        if (o.status === "issued") {
          all[orderId] = { ...o, status: "pending", submittedAt: Date.now() };
          await save(all);
        }
        return all[orderId];
      }),
    list: async (statuses, limit) => {
      const all = Object.values(await load())
        .filter((o) => statuses.includes(o.status))
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, limit);
      return Promise.all(
        all.map(async (o) => {
          const s = await getShare(o.shareId);
          return { ...o, recipient: s?.o ?? "", title: s?.t ?? "", productName: s?.p.name ?? "", recordedAmount: o.recordedAmount ?? null, refundAmount: o.refundAmount ?? 0 };
        }),
      );
    },
    confirm: (orderId) =>
      exclusive(async () => {
        const all = await load();
        const o = all[orderId];
        if (!o) throw new PaymentStoreError("order_not_found");
        const summary = await getContributionSummary(o.shareId);
        if (o.status === "confirmed")
          return {
            shareId: o.shareId,
            kind: o.kind,
            recordedAmount: o.recordedAmount ?? 0,
            refundAmount: o.refundAmount ?? 0,
            collected: summary?.collected ?? 0,
            goal: summary?.goal ?? null,
            completedNow: false,
            already: true,
          };
        if (!open(o)) throw new PaymentStoreError("order_closed");
        let recorded = 0;
        let contributionId: string | undefined;
        let completedNow = false;
        let collected = summary?.collected ?? 0;
        let goal = summary?.goal ?? null;
        try {
          const r = await saveDepositContribution(o.shareId, { nickname: o.nickname, message: o.message, amount: o.amount });
          recorded = r.contribution.amount;
          contributionId = r.contribution.id;
          completedNow = r.completedNow;
          collected = r.collected;
          goal = r.goal;
        } catch (e) {
          if (!(e instanceof ContributeError) || e.code !== "funding_closed") throw e;
        }
        const refundAmount = o.amount - recorded;
        all[orderId] = { ...o, status: "confirmed", confirmedAt: Date.now(), contributionId, recordedAmount: recorded, refundAmount, refundStatus: refundAmount > 0 ? "required" : "none", updatedAt: Date.now() };
        await save(all);
        return { shareId: o.shareId, kind: o.kind, recordedAmount: recorded, refundAmount, collected, goal, completedNow, already: false };
      }),
    cancel: (orderId) =>
      exclusive(async () => {
        const all = await load();
        const o = all[orderId];
        if (o && open(o)) {
          all[orderId] = { ...o, status: "canceled", updatedAt: Date.now() };
          await save(all);
        }
      }),
    listRefundAttention: async (limit) =>
      Object.values(await load())
        .flatMap((o) =>
          o.refundStatus === "required" || o.refundStatus === "failed"
            ? [{ orderId: o.orderId, shareId: o.shareId, depositCode: o.depositCode, nickname: o.nickname, amount: o.amount, refundAmount: o.refundAmount ?? 0, refundStatus: o.refundStatus, updatedAt: null }]
            : [],
        )
        .slice(0, limit),
    markRefundDone: (orderId) =>
      exclusive(async () => {
        const all = await load();
        const o = all[orderId];
        if (o?.refundStatus === "required" || o?.refundStatus === "failed") {
          all[orderId] = { ...o, refundStatus: "done", updatedAt: Date.now() };
          await save(all);
        }
      }),
    openTopup: async (shareId) =>
      Object.values(await load())
        .filter((o) => o.shareId === shareId && o.kind === "topup" && open(o))
        .sort((a, b) => b.createdAt - a.createdAt)[0] ?? null,
  };
}

const store: PaymentStore =
  process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
    ? supabaseStore(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)
    : fileStore();

const CODE_ATTEMPTS = 8;
export const newDepositOrderId = () => `dp_${randomUUID().replace(/-/g, "")}`;

/**
 * 입금 코드를 발급하며 주문을 만든다. 확인 대기 중인 다른 주문과 코드가 겹치면 숫자를 바꿔 다시 시도한다.
 * recipientName: 받는 사람(선물 주인공) 이름 — 코드 앞 2~3글자
 */
export async function createDepositOrder(o: Omit<NewDeposit, "orderId" | "depositCode">, recipientName: string): Promise<DepositOrder> {
  for (let i = 0; i < CODE_ATTEMPTS; i++) {
    const order = { ...o, orderId: newDepositOrderId(), depositCode: makeDepositCode(recipientName) };
    if (!isDepositCode(order.depositCode)) throw new PaymentStoreError("bad_code", { code: order.depositCode });
    try {
      await store.create(order);
      return { ...order, status: "issued", createdAt: Date.now(), submittedAt: null, confirmedAt: null };
    } catch (e) {
      if (e instanceof PaymentStoreError && e.code === "code_conflict") continue;
      throw e;
    }
  }
  throw new PaymentStoreError("code_exhausted");
}

export const getDepositOrder = (orderId: string) => store.get(orderId);
export const submitDepositOrder = (orderId: string) => store.submit(orderId);
export const listDepositOrders = (statuses: DepositStatus[], limit: number) => store.list(statuses, limit);
export const confirmDepositOrder = (orderId: string) => store.confirm(orderId);
export const cancelDepositOrder = (orderId: string) => store.cancel(orderId);
export const listRefundAttention = (limit: number) => store.listRefundAttention(limit);
export const markRefundDone = (orderId: string) => store.markRefundDone(orderId);
/** 받는 사람이 차액 입금 코드를 받아 처리 대기 중인 주문 (있으면 모바일 상품권 전환을 막는다) */
export const openTopupOrder = (shareId: string) => store.openTopup(shareId);

/** 참여 요약 + 공동 선물 상태 + 배송 접수. 화면 동기화와 공유 화면이 함께 쓴다 */
/** 주문 번호 형식 (newDepositOrderId) */
export const DEPOSIT_ORDER_ID_RE = /^dp_[0-9a-f]{32}$/;
/** 한 번에 확인할 수 있는 내 주문 수 */
const MAX_MY_ORDERS = 20;

export async function getFundingSummary(shareId: string, ownerKey?: string, myOrderIds: string[] = []): Promise<ContributionSummary | null> {
  const summary = await getContributionSummary(shareId, ownerKey);
  if (!summary) return null;
  const share = await getShare(shareId);
  const goal = summary.goal && summary.goal > 0 ? summary.goal : share ? goalWithFee(share.p.price, summary.feePercent) : 0;
  const status = giftStatusOf({ stored: summary.status, collected: summary.collected, goal, deadline: share?.d ?? Date.now() });
  const stored = await getDelivery(shareId);
  // 배송지·차액 입금 코드는 수령인에게만 내보낸다
  const isOwner = !!ownerKey && (await verifyShareKey(shareId, ownerKey));
  const open = isOwner && status === "PENDING_CHOICE" && !stored ? await store.openTopup(shareId) : null;
  const topup = open && (open.status === "issued" || open.status === "pending") ? { orderId: open.orderId, depositCode: open.depositCode, amount: open.amount, status: open.status } : null;
  const delivery = stored && { requestedAt: stored.requestedAt, ...(isOwner && stored.shipping ? { shipping: stored.shipping } : {}) };
  const ids = [...new Set(myOrderIds.filter((id) => DEPOSIT_ORDER_ID_RE.test(id)))].slice(0, MAX_MY_ORDERS);
  const mine = ids.length ? await store.mine(shareId, ids) : undefined;
  return { ...summary, status, delivery, ...(isOwner ? { topup } : {}), ...(mine ? { mine } : {}) };
}

/** 지금 이 선물에 보낼 수 있는지. 선물을 읽지 못하면 null */
export async function fundingAvailability(shareId: string) {
  const share = await getShare(shareId);
  if (!share) return null;
  const summary = await getFundingSummary(shareId);
  if (!summary) return null;
  const goal = summary.goal && summary.goal > 0 ? summary.goal : goalWithFee(share.p.price, summary.feePercent);
  const status = summary.status ?? "ACTIVE";
  return {
    status,
    /** 친구가 선물을 보낼 수 있는지 */
    open: status === "ACTIVE" && share.d > Date.now() && summary.collected < goal,
    achieved: status === "COMPLETED_FULL" || summary.collected >= goal,
    /** 수령인이 차액 송금 또는 모바일 상품권 전환을 고를 수 있는지 */
    pendingChoice: status === "PENDING_CHOICE" && !summary.delivery,
    remaining: Math.max(0, goal - summary.collected),
    goal,
    feePercent: summary.feePercent,
    collected: summary.collected,
    productName: share.p.name,
    recipientName: share.o,
    title: share.t,
  };
}
