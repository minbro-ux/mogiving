-- 모바일 상품권 전환 금액을 1,000원 단위 내림으로 바꾼다
--   전환 금액 = floor((모인 금액 × 100 / (100 + 수수료%)) / 1000) × 1000   예) 30,000원 → 28,000원, 80,000원 → 76,000원
--   1만 원 단위는 받는 사람이 고른 상품권으로, 1천 원 단위 잔액은 GS25 모바일 상품권으로 보낸다 (운영자 수동 발송)
--   1,000원 미만이 되는 적립 금액은 전환할 수 없다 (unavailable)
-- 앱(lib/shareStore)은 이 마이그레이션 전의 함수가 원 단위로 저장해도 곧바로 1,000원 단위로 바로잡으므로, 적용 순서는 상관없다.

create or replace function public.mogiving_convert_voucher(p_share_id text, p_fee_percent integer, p_request jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.mogiving_shares%rowtype;
  v_goal integer;
  v_amount bigint;
  v_req jsonb;
begin
  select * into s from public.mogiving_shares where id = p_share_id for update;
  if not found then
    return jsonb_build_object('result', 'not_found');
  end if;
  if s.gift_status = 'CONVERTED_VOUCHER' then
    return jsonb_build_object('result', 'already', 'request', s.voucher_request);
  end if;

  v_goal := public.mogiving_share_goal(s.goal, s.payload);
  v_amount := ((s.collected_amount::bigint * 100) / (100 + greatest(p_fee_percent, 0))) / 1000 * 1000;
  if s.gift_status not in ('ACTIVE', 'PENDING_CHOICE')
     or s.delivery_requested_at is not null
     or s.collected_amount <= 0
     or v_amount < 1000
     or (v_goal is not null and s.collected_amount >= v_goal)
     or ((s.payload->>'d')::numeric > extract(epoch from now()) * 1000) then
    return jsonb_build_object('result', 'unavailable');
  end if;

  v_req := coalesce(p_request, '{}'::jsonb) || jsonb_build_object(
    'amount', v_amount,
    'collected', s.collected_amount,
    'requestedAt', (extract(epoch from now()) * 1000)::bigint
  );

  update public.mogiving_shares
  set gift_status = 'CONVERTED_VOUCHER', voucher_request = v_req, updated_at = now()
  where id = p_share_id;

  return jsonb_build_object('result', 'converted', 'request', v_req);
end;
$$;

revoke execute on function public.mogiving_convert_voucher(text, integer, jsonb) from public, anon, authenticated;
grant execute on function public.mogiving_convert_voucher(text, integer, jsonb) to service_role;

notify pgrst, 'reload schema';
