-- 토스페이먼츠 PG 결제 → 고유 입금 코드 계좌송금으로 전환
--
-- 흐름 (mogiving_payment_orders, payment_method = 'transfer')
--   issued    선물하기 2단계에서 입금 코드(deposit_code) 발급 — 아직 '송금 완료'를 누르지 않음
--   pending   보낸 사람이 [송금 완료했어요]를 누름 → 운영자 입금 확인 대기 (텔레그램 알림)
--   confirmed 운영자가 통장 입금을 확인 → mogiving_confirm_deposit()가 조각·달성률에 합산
--   canceled  입금되지 않아 운영자가 취소
-- 입금 확인 전에는 조각·롤링페이퍼에 반영되지 않는다.
-- 확인 시점에 선물이 이미 다 채워졌거나 상품권으로 전환됐다면 남는 금액은 refund_status = 'required'로 남겨 운영자가 돌려준다.
--
-- 이전 카드 결제(payment_method = 'card') 주문 행과 함수(mogiving_finalize_payment)는 기록 보존을 위해 그대로 둔다.

-- 1) 결제 방식 · 입금 코드 · 시각
alter table public.mogiving_payment_orders
  add column if not exists payment_method text not null default 'card',
  add column if not exists deposit_code text,
  add column if not exists submitted_at timestamptz,
  add column if not exists confirmed_at timestamptz;

do $$
begin
  alter table public.mogiving_payment_orders
    add constraint mogiving_payment_orders_payment_method_check check (payment_method in ('card', 'transfer'));
exception when duplicate_object then null;
end $$;

-- 받는 분 통장 표시가 잘리지 않게 6자 이내 (예: 예진402)
do $$
begin
  alter table public.mogiving_payment_orders
    add constraint mogiving_payment_orders_deposit_code_check check (deposit_code is null or char_length(deposit_code) between 2 and 6);
exception when duplicate_object then null;
end $$;

-- 2) 주문 상태에 계좌송금 단계 추가
alter table public.mogiving_payment_orders drop constraint if exists mogiving_payment_orders_status_check;
alter table public.mogiving_payment_orders
  add constraint mogiving_payment_orders_status_check
  check (status in ('issued', 'pending', 'approved', 'finalized', 'confirmed', 'failed', 'canceled'));

comment on column public.mogiving_payment_orders.payment_method is 'card: 이전 토스페이먼츠 카드 결제 | transfer: 고유 입금 코드 계좌송금';
comment on column public.mogiving_payment_orders.deposit_code is '받는 분 통장 표시용 입금 코드 (받는 사람 이름 앞 2~3글자 + 숫자 3자리, 6자 이내). 확인 대기 중인 주문끼리는 겹치지 않는다';
comment on column public.mogiving_payment_orders.submitted_at is '보낸 사람이 [송금 완료했어요]를 누른 시각';
comment on column public.mogiving_payment_orders.confirmed_at is '운영자가 입금을 확인한 시각';

-- 3) 확인 대기 중(issued·pending)인 입금 코드는 서로 겹치지 않게
create unique index if not exists mogiving_payment_orders_open_deposit_code_uidx
  on public.mogiving_payment_orders (deposit_code)
  where payment_method = 'transfer' and status in ('issued', 'pending');

create index if not exists mogiving_payment_orders_transfer_idx
  on public.mogiving_payment_orders (status, created_at)
  where payment_method = 'transfer';

-- 4) 운영자 입금 확인: 주문·선물 행을 잠그고 남은 금액까지만 조각에 합산한다. 같은 주문으로 다시 불러도 한 번만 반영된다.
--    선물 기간이 끝난 뒤(PENDING_CHOICE)라도 수령 방식을 고르기 전이면 반영한다 (마감 전에 보낸 송금을 다음 날 확인하는 경우)
create or replace function public.mogiving_confirm_deposit(p_order_id text)
returns table (
  share_id text,
  kind text,
  contribution_id uuid,
  recorded_amount integer,
  refund_amount integer,
  collected_amount integer,
  contribution_count integer,
  goal integer,
  completed_now boolean,
  already_confirmed boolean
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  o public.mogiving_payment_orders%rowtype;
  s public.mogiving_shares%rowtype;
  v_goal integer;
  v_amount integer := 0;
  v_id uuid;
  v_completed boolean := false;
begin
  select * into o from public.mogiving_payment_orders po where po.order_id = p_order_id for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;
  if o.payment_method <> 'transfer' then
    raise exception 'not_transfer' using errcode = 'P0001';
  end if;

  if o.status = 'confirmed' then
    return query
      select o.share_id, o.kind, o.contribution_id, o.recorded_amount, o.refund_amount,
             sh.collected_amount, sh.contribution_count, sh.goal, false, true
      from public.mogiving_shares sh
      where sh.id = o.share_id;
    return;
  end if;
  if o.status not in ('issued', 'pending') then
    raise exception 'order_closed' using errcode = 'P0001';
  end if;

  select * into s from public.mogiving_shares sh where sh.id = o.share_id for update;
  if not found then
    raise exception 'share_not_found' using errcode = 'P0001';
  end if;

  v_goal := public.mogiving_share_goal(s.goal, s.payload);
  if v_goal is not null
     and s.gift_status in ('ACTIVE', 'PENDING_CHOICE')
     and s.delivery_requested_at is null
     and s.collected_amount < v_goal then
    v_amount := least(o.amount, v_goal - s.collected_amount);
    v_completed := s.collected_amount + v_amount >= v_goal;

    insert into public.mogiving_contributions (share_id, nickname, message, amount)
    values (o.share_id, o.nickname, coalesce(o.message, ''), v_amount)
    returning mogiving_contributions.id into v_id;

    update public.mogiving_shares sh
    set goal = v_goal,
        collected_amount = s.collected_amount + v_amount,
        contribution_count = s.contribution_count + 1,
        gift_status = case when v_completed then 'COMPLETED_FULL' else s.gift_status end,
        completed_at = case when v_completed then now() else s.completed_at end,
        updated_at = now()
    where sh.id = o.share_id;
  end if;

  update public.mogiving_payment_orders po
  set status = 'confirmed',
      contribution_id = v_id,
      recorded_amount = v_amount,
      refund_amount = o.amount - v_amount,
      refund_status = case when o.amount > v_amount then 'required' else 'none' end,
      confirmed_at = now(),
      updated_at = now()
  where po.order_id = p_order_id;

  return query
    select o.share_id, o.kind, v_id, v_amount, o.amount - v_amount,
           sh.collected_amount, sh.contribution_count, sh.goal, v_completed, false
    from public.mogiving_shares sh
    where sh.id = o.share_id;
end;
$$;

revoke execute on function public.mogiving_confirm_deposit(text) from public, anon, authenticated;
grant execute on function public.mogiving_confirm_deposit(text) to service_role;

notify pgrst, 'reload schema';
