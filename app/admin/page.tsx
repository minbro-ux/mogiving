import type { Metadata } from "next";
import { adminConfigured, isAdmin } from "@/lib/adminAuth";
import { kstDateTime, toAdminView } from "@/lib/adminRows";
import { won } from "@/lib/format";
import { gs25PiecesText, splitVoucher, voucherSplitShort } from "@/lib/voucherSplit";
import { type DepositAdminRow, type DepositStatus, type RefundAttention, listDepositOrders, listRefundAttention } from "@/lib/paymentStore";
import { FREE_FEE_SLOTS } from "@/lib/feePromo";
import { listSharesForAdmin } from "@/lib/shareStore";
import { CopyButton } from "./CopyButton";

export const dynamic = "force-dynamic";

// 운영자 전용: 검색엔진 색인·미리보기 차단. 앱 어디에도 이 페이지로 가는 링크를 두지 않는다
export const metadata: Metadata = {
  title: "모기빙 관리자",
  robots: { index: false, follow: false, nocache: true },
  openGraph: null,
  twitter: null,
};

const REFUND_ATTENTION_LIMIT = 100;
const DEPOSIT_LIMIT = 200;
const RECENT_LIMIT = 30;

type Props = { searchParams: { error?: string; notice?: string; amount?: string } };

export default async function AdminPage({ searchParams }: Props) {
  if (!isAdmin()) return <LoginScreen error={searchParams.error === "1"} configured={adminConfigured()} />;

  let rows: ReturnType<typeof toAdminView>[] = [];
  let loadError = false;
  try {
    rows = (await listSharesForAdmin()).map(toAdminView);
  } catch {
    loadError = true;
  }

  // 입금 확인 대기 (계좌송금)
  let waiting: DepositAdminRow[] = [];
  let recent: DepositAdminRow[] = [];
  let depositLoadError = false;
  try {
    waiting = (await listDepositOrders(["pending", "issued"], DEPOSIT_LIMIT)).sort((a, b) => (a.status === b.status ? a.createdAt - b.createdAt : a.status === "pending" ? -1 : 1));
    recent = await listDepositOrders(["confirmed", "canceled"], RECENT_LIMIT);
  } catch (e) {
    depositLoadError = true;
    console.error("[admin] 입금 확인 목록 조회 실패", { error: e instanceof Error ? e.message : String(e), detail: (e as { detail?: unknown }).detail });
  }

  // 조회 실패를 "반환할 금액 없음"으로 보이지 않게 따로 표시한다
  let refunds: RefundAttention[] = [];
  let refundLoadError = false;
  try {
    refunds = await listRefundAttention(REFUND_ATTENTION_LIMIT);
  } catch (e) {
    refundLoadError = true;
    console.error("[admin] 초과 입금 반환 목록 조회 실패", { error: e instanceof Error ? e.message : String(e), detail: (e as { detail?: unknown }).detail });
  }

  return (
    <main className="flex-1 bg-gray-50 px-4 py-6 text-gray-900 sm:px-8">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">모기빙 운영자 대시보드</h1>
          <p className="mt-1 text-sm text-gray-500">입금 대기 {waiting.filter((d) => d.status === "pending").length}건 · 공동 선물 {rows.length}건 · 최신 등록순 · 발주 대기 {rows.filter((r) => r.deliveryRequestedAt).length}건 · 상품권 발송 필요 {rows.filter((r) => r.voucher && !r.voucher.sentAt).length}건</p>
        </div>
        <div className="flex items-center gap-2">
          <a href="/api/admin/export" className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
            발주용 CSV(엑셀) 다운로드
          </a>
          <form action="/api/admin/logout" method="post">
            <button className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100">잠그기</button>
          </form>
        </div>
      </header>

      {loadError && <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">저장소에서 목록을 불러오지 못했어요. 잠시 후 새로고침해 주세요.</p>}

      <NoticeBar notice={searchParams.notice} amount={searchParams.amount} />
      {!loadError && <FreeFeePanel rows={rows.filter((r) => r.feeFree)} />}
      {depositLoadError ? (
        <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-700">입금 확인 목록을 불러오지 못했어요. Supabase에 마이그레이션 20261130000000_mogiving_bank_transfer.sql이 적용됐는지 확인해 주세요.</p>
      ) : (
        <DepositPanel waiting={waiting} recent={recent} />
      )}
      {refundLoadError && <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-700">초과 입금 반환 목록을 불러오지 못했어요. 새로고침해 주세요.</p>}
      {refunds.length > 0 && <RefundAttentionPanel refunds={refunds} />}

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="w-full min-w-[1250px] text-left text-sm">
          <thead className="bg-gray-100 text-xs uppercase text-gray-600">
            <tr>
              <th className="px-3 py-2 font-semibold">등록 일시</th>
              <th className="px-3 py-2 font-semibold">상품</th>
              <th className="px-3 py-2 font-semibold">구매 링크</th>
              <th className="px-3 py-2 font-semibold">옵션</th>
              <th className="px-3 py-2 font-semibold">선물 상태</th>
              <th className="px-3 py-2 font-semibold">배송 · 상품권 정보</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 align-top">
            {rows.length === 0 && !loadError && (
              <tr>
                <td colSpan={6} className="px-3 py-10 text-center text-gray-400">
                  아직 등록된 공동 선물이 없어요
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-gray-50">
                <td className="whitespace-nowrap px-3 py-3 text-gray-600">
                  {kstDateTime(r.createdAt)}
                  <div className="mt-1">
                    <a href={`/f/${r.id}`} target="_blank" rel="noreferrer" className="font-mono text-xs text-gray-400 hover:underline">
                      /f/{r.id}
                    </a>
                  </div>
                </td>
                <td className="max-w-[280px] px-3 py-3">
                  <div className="font-medium">{r.productName}</div>
                  <div className="text-xs text-gray-500">
                    {[r.mall, r.brand].filter(Boolean).join(" · ")} · {r.owner}님
                  </div>
                </td>
                <td className="whitespace-nowrap px-3 py-3">
                  {r.productUrl ? (
                    <a
                      href={r.productUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      title={r.productUrl}
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      상품 구매하러 가기 ↗
                    </a>
                  ) : (
                    <span className="text-gray-400">링크 없음</span>
                  )}
                </td>
                <td className="px-3 py-3">{r.option || <span className="text-gray-400">-</span>}</td>
                <td className="whitespace-nowrap px-3 py-3">
                  <div className="mb-1 text-xs font-semibold text-gray-700">{r.statusLabel}</div>
                  <div className="font-medium">
                    {won(r.raised)} <span className="text-gray-400">/ {won(r.goal)}</span>
                  </div>
                  {r.feeFree && <div className="mt-0.5 text-[11px] font-semibold text-green-700">선착순 수수료 무료</div>}
                  <div className="mt-1 flex items-center gap-2">
                    <div className="h-1.5 w-24 overflow-hidden rounded-full bg-gray-200">
                      <div className={`h-full ${r.rate >= 100 ? "bg-green-500" : "bg-blue-500"}`} style={{ width: `${Math.min(100, r.rate)}%` }} />
                    </div>
                    <span className={`text-xs font-semibold ${r.rate >= 100 ? "text-green-600" : "text-blue-600"}`}>{r.rate}%</span>
                  </div>
                  {r.estimated && <div className="mt-1 text-[11px] text-gray-400">완성도 기준 추정치</div>}
                </td>
                <td className="px-3 py-3">
                  {r.voucher && (
                    <div className={`mb-2 rounded-lg p-2 text-xs ${r.voucher.sentAt ? "bg-green-50 text-green-900" : "bg-blue-50 text-blue-900"}`}>
                      <div className="font-semibold">
                        상품권 전환 신청 {kstDateTime(r.voucher.requestedAt)} · {r.voucher.sentAt ? `발송 완료 ${kstDateTime(r.voucher.sentAt)}` : "발송 필요"}
                      </div>
                      <div className="mt-1 text-sm font-bold">{voucherSplitShort(r.voucher.type, r.voucher.amount)}</div>
                      {splitVoucher(r.voucher.amount).gs25 > 0 && <div className="mt-0.5">GS25 권종: {gs25PiecesText(splitVoucher(r.voucher.amount).gs25)}</div>}
                      <div className="mt-0.5">
                        합계 {won(r.voucher.amount)} (모인 금액 {won(r.voucher.collected)}) → {r.voucher.name} {r.voucher.phone}
                      </div>
                      {!r.voucher.sentAt && (
                        <form action="/api/admin/voucher" method="post" className="mt-1.5">
                          <input type="hidden" name="shareId" value={r.id} />
                          <button className="rounded-md bg-blue-700 px-2.5 py-1 font-semibold text-white hover:bg-blue-800">발송 완료로 변경</button>
                        </form>
                      )}
                    </div>
                  )}
                  {r.deliveryRequestedAt && (
                    <div className="mb-1.5 inline-block rounded bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-700">배송 접수 {kstDateTime(r.deliveryRequestedAt)} · 발주 필요</div>
                  )}
                  {r.recipient || r.address ? (
                    <div className="space-y-0.5">
                      <div>
                        <span className="font-medium">{r.recipient || "-"}</span> <span className="text-gray-500">{r.phone}</span>
                      </div>
                      <div className="flex items-start gap-2">
                        <span className="max-w-[320px]">{r.address || "-"}</span>
                        {r.address && <CopyButton text={r.address} />}
                      </div>
                      {r.memo && <div className="text-xs text-gray-500">메모: {r.memo}</div>}
                    </div>
                  ) : (
                    <span className="text-gray-400">미입력</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}

const NOTICE_TEXT: Record<string, { tone: "ok" | "warn"; text: string }> = {
  confirmed: { tone: "ok", text: "입금을 확인했어요. 조각·달성률에 반영됐어요." },
  confirmed_refund: { tone: "warn", text: "입금을 확인했지만 선물이 먼저 채워졌거나 수령 방식이 정해져 일부(또는 전액)를 반영하지 못했어요. 아래 '초과 입금 반환' 목록에서 돌려준 뒤 반환 완료를 눌러 주세요." },
  already: { tone: "ok", text: "이미 확인된 입금이에요." },
  canceled: { tone: "ok", text: "송금 요청을 취소했어요." },
  refunded: { tone: "ok", text: "반환 완료로 표시했어요." },
  voucher_sent: { tone: "ok", text: "모바일 상품권을 발송 완료로 표시했어요." },
  voucher_missing: { tone: "warn", text: "상품권 전환 신청을 찾지 못했어요." },
  free_fee_applied: { tone: "ok", text: "수수료 무료를 적용했어요. 아래 목록에서 맞는 선물인지 확인해 주세요." },
  free_fee_canceled: { tone: "ok", text: "수수료 무료를 취소했어요. 다시 5%가 포함돼요." },
  free_fee_already: { tone: "warn", text: "이미 처리된 선물이에요. 바뀐 것은 없어요." },
  free_fee_full: { tone: "warn", text: "무료 자리가 다 찼어요. 이 선물은 5% 그대로예요." },
  free_fee_closed: { tone: "warn", text: "바꿀 수 없는 선물이에요. 기간이 끝났거나, 이미 선물 금액만큼 모였어요." },
  free_fee_not_found: { tone: "warn", text: "이 링크의 선물을 찾지 못했어요." },
  free_fee_bad_link: { tone: "warn", text: "선물 링크가 아니에요. https://www.mogiving.app/f/… 모양의 링크를 붙여넣어 주세요." },
  free_fee_error: { tone: "warn", text: "처리하지 못했어요. 아래 무료 목록과 선물 총액을 확인한 뒤 다시 시도해 주세요." },
  order_closed: { tone: "warn", text: "이미 처리(확인·취소)된 요청이에요." },
  order_not_found: { tone: "warn", text: "송금 요청을 찾지 못했어요." },
  bad_request: { tone: "warn", text: "요청이 올바르지 않아요." },
  store_unavailable: { tone: "warn", text: "저장소에 연결하지 못했어요. 잠시 후 다시 시도해 주세요. (마이그레이션 20261130000000 적용 여부도 확인해 주세요)" },
};

const DEPOSIT_STATUS_LABEL: Record<DepositStatus, string> = {
  issued: "코드만 발급 (송금 완료 미클릭)",
  pending: "입금 대기",
  confirmed: "입금 확인",
  canceled: "취소",
};

function NoticeBar({ notice, amount }: { notice?: string; amount?: string }) {
  const n = notice ? NOTICE_TEXT[notice] : undefined;
  if (!n) return null;
  return (
    <p className={`mb-4 rounded-lg p-3 text-sm font-semibold ${n.tone === "ok" ? "bg-green-50 text-green-800" : "bg-amber-50 text-amber-900"}`}>
      {n.text}
      {notice === "confirmed_refund" && amount && Number(amount) > 0 && ` (반환할 금액 ${won(Number(amount))})`}
    </p>
  );
}

/** 선착순 수수료 무료: 인스타 DM으로 받은 링크를 붙여넣어 그 선물만 무료로 바꾼다 */
function FreeFeePanel({ rows }: { rows: ReturnType<typeof toAdminView>[] }) {
  const left = Math.max(0, FREE_FEE_SLOTS - rows.length);
  return (
    <section className="mb-5 rounded-xl border border-gray-200 bg-white p-4 text-sm">
      <h2 className="text-base font-bold">
        수수료 무료 (인스타 DM 인증){" "}
        <span className="text-yellow-700">
          {rows.length}/{FREE_FEE_SLOTS}명
        </span>
      </h2>
      {left > 0 ? (
        <form action="/api/admin/free-fee" method="post" className="mt-3 flex flex-wrap gap-2">
          <input name="link" required aria-label="DM으로 받은 선물 링크" placeholder="DM으로 받은 선물 링크 붙여넣기" className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-blue-500" />
          <button name="action" value="apply" className="rounded-lg bg-gray-900 px-4 py-2 font-bold text-point hover:bg-black">
            무료 적용
          </button>
        </form>
      ) : (
        <p className="mt-2 text-gray-600">자리가 다 찼어요. 사이트의 행사 안내도 사라졌어요.</p>
      )}
      {rows.length > 0 && (
        <ul className="mt-3 divide-y divide-gray-100">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <a href={`/f/${r.id}`} target="_blank" rel="noreferrer" className="font-medium hover:underline">
                {r.owner}님 · {r.productName}
              </a>
              <span className="text-gray-500">총액 {won(r.goal)}</span>
              {r.status === "ACTIVE" && (
                <form action="/api/admin/free-fee" method="post" className="ml-auto">
                  <input type="hidden" name="link" value={r.id} />
                  <button name="action" value="cancel" className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-100">
                    무료 취소
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** 입금 확인 대기 목록: 통장 입금 내역의 '보낸 분 표시'와 입금 코드를 맞춰 보고 [입금 확인] */
function DepositPanel({ waiting, recent }: { waiting: DepositAdminRow[]; recent: DepositAdminRow[] }) {
  const pending = waiting.filter((d) => d.status === "pending");
  return (
    <section id="deposits" className="mb-5 rounded-xl border border-gray-900 bg-white p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-bold">
          💸 입금 확인 대기 <span className="text-yellow-700">{pending.length}건</span>
          <span className="ml-2 text-xs font-medium text-gray-500">+ 코드만 발급 {waiting.length - pending.length}건</span>
        </h2>
        <p className="text-xs text-gray-500">통장 입금 내역의 보낸 분 표시(입금 코드)·금액이 같을 때만 [입금 확인]을 눌러 주세요. 누르면 즉시 조각에 반영돼요.</p>
      </div>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="bg-gray-100 text-xs text-gray-600">
            <tr>
              <th className="px-3 py-2 font-semibold">입금 코드</th>
              <th className="px-3 py-2 font-semibold">금액</th>
              <th className="px-3 py-2 font-semibold">보낸 사람</th>
              <th className="px-3 py-2 font-semibold">선물 (받는 사람)</th>
              <th className="px-3 py-2 font-semibold">상태 · 시각</th>
              <th className="px-3 py-2 font-semibold">처리</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 align-top">
            {waiting.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-gray-400">
                  확인할 송금이 없어요
                </td>
              </tr>
            )}
            {waiting.map((d) => (
              <tr key={d.orderId} className={d.status === "pending" ? "bg-[#F7FFE0]" : ""}>
                <td className="whitespace-nowrap px-3 py-3">
                  <span className="rounded-md bg-gray-900 px-2 py-1 font-mono text-base font-bold tracking-wide text-point">{d.depositCode}</span>
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-base font-bold">{won(d.amount)}</td>
                <td className="max-w-[200px] px-3 py-3">
                  <div className="font-medium">{d.nickname}</div>
                  {d.kind === "topup" && <div className="text-xs font-semibold text-orange-600">받는 사람 차액 송금</div>}
                  {d.message && <div className="mt-0.5 line-clamp-2 text-xs text-gray-500">“{d.message}”</div>}
                </td>
                <td className="max-w-[260px] px-3 py-3">
                  <a href={`/f/${d.shareId}`} target="_blank" rel="noreferrer" className="font-medium hover:underline">
                    {d.title || d.shareId}
                  </a>
                  <div className="text-xs text-gray-500">
                    {d.productName} · {d.recipient}님
                  </div>
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-xs">
                  <div className={`font-semibold ${d.status === "pending" ? "text-green-700" : "text-gray-500"}`}>{DEPOSIT_STATUS_LABEL[d.status]}</div>
                  <div className="text-gray-500">발급 {kstDateTime(d.createdAt)}</div>
                  {d.submittedAt && <div className="text-gray-500">송금 완료 {kstDateTime(d.submittedAt)}</div>}
                </td>
                <td className="whitespace-nowrap px-3 py-3">
                  <div className="flex gap-1.5">
                    <form action="/api/admin/deposits" method="post">
                      <input type="hidden" name="orderId" value={d.orderId} />
                      <button name="action" value="confirm" className="rounded-lg bg-gray-900 px-3 py-1.5 text-xs font-bold text-point hover:bg-black">
                        입금 확인
                      </button>
                    </form>
                    <form action="/api/admin/deposits" method="post">
                      <input type="hidden" name="orderId" value={d.orderId} />
                      <button name="action" value="cancel" className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-100">
                        취소
                      </button>
                    </form>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {recent.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-xs font-semibold text-gray-500">최근 처리 내역 {recent.length}건</summary>
          <ul className="mt-2 divide-y divide-gray-100 text-xs">
            {recent.map((d) => (
              <li key={d.orderId} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-1.5">
                <span className="font-mono font-bold">{d.depositCode}</span>
                <span>{won(d.amount)}</span>
                <span className="text-gray-500">{d.nickname}</span>
                <span className="text-gray-500">{d.title}</span>
                <span className={d.status === "confirmed" ? "font-semibold text-green-700" : "text-gray-400"}>
                  {DEPOSIT_STATUS_LABEL[d.status]}
                  {d.status === "confirmed" && d.recordedAmount !== null && d.recordedAmount < d.amount && ` · 반영 ${won(d.recordedAmount)}`}
                </span>
                {d.confirmedAt && <span className="text-gray-400">{kstDateTime(d.confirmedAt)}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function RefundAttentionPanel({ refunds }: { refunds: RefundAttention[] }) {
  return (
    <section className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
      <h2 className="font-bold">
        초과 입금 반환 필요 {refunds.length}
        {refunds.length >= REFUND_ATTENTION_LIMIT ? "건 이상" : "건"}
      </h2>
      <p className="mt-1 text-xs text-red-800">선물이 먼저 채워졌거나 수령 방식이 정해진 뒤 확인돼 조각에 반영하지 못한 금액이에요. 보낸 계좌로 돌려준 뒤 [반환 완료]를 눌러 주세요.</p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-xs">
          <thead className="text-red-700">
            <tr>
              <th className="py-1 pr-3 font-semibold">입금 코드</th>
              <th className="py-1 pr-3 font-semibold">보낸 사람</th>
              <th className="py-1 pr-3 font-semibold">선물</th>
              <th className="py-1 pr-3 font-semibold">반환 금액</th>
              <th className="py-1 pr-3 font-semibold">마지막 변경</th>
              <th className="py-1 font-semibold">처리</th>
            </tr>
          </thead>
          <tbody>
            {refunds.map((r) => (
              <tr key={r.orderId} className="border-t border-red-100">
                <td className="py-1.5 pr-3 font-mono font-bold">{r.depositCode ?? r.orderId}</td>
                <td className="py-1.5 pr-3">{r.nickname}</td>
                <td className="py-1.5 pr-3">
                  <a href={`/f/${r.shareId}`} target="_blank" rel="noreferrer" className="font-mono hover:underline">
                    {r.shareId}
                  </a>
                </td>
                <td className="py-1.5 pr-3">
                  {won(r.refundAmount)} <span className="text-red-700">/ 입금 {won(r.amount)}</span>
                </td>
                <td className="py-1.5 pr-3">{r.updatedAt ? kstDateTime(r.updatedAt) : "-"}</td>
                <td className="py-1.5">
                  <form action="/api/admin/deposits" method="post">
                    <input type="hidden" name="orderId" value={r.orderId} />
                    <button name="action" value="refunded" className="rounded-md bg-red-700 px-2 py-1 font-semibold text-white hover:bg-red-800">
                      반환 완료
                    </button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function LoginScreen({ error, configured }: { error: boolean; configured: boolean }) {
  return (
    <main className="flex flex-1 flex-col bg-gray-50 px-4">
      <form action="/api/admin/login" method="post" className="m-auto w-full max-w-sm rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
        <h1 className="text-lg font-bold text-gray-900">🔒 운영자 전용</h1>
        <p className="mt-1 text-sm text-gray-500">관리자 비밀번호를 입력해 주세요.</p>
        {!configured && <p className="mt-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-700">ADMIN_PASSWORD 환경변수가 설정되지 않아 잠겨 있어요.</p>}
        <input
          type="password"
          name="password"
          autoComplete="current-password"
          required
          autoFocus
          className="mt-4 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
          placeholder="비밀번호"
        />
        {error && <p className="mt-2 text-xs text-red-600">비밀번호가 올바르지 않아요.</p>}
        <button className="mt-4 w-full rounded-lg bg-gray-900 py-2 text-sm font-semibold text-white hover:bg-gray-800">잠금 해제</button>
      </form>
    </main>
  );
}
