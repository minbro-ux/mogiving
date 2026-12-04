-- 실제 유저 오픈 전 권한 잠금 (2026-12-05)
-- 앱은 서버에서 service_role 키로만 DB에 접근한다. 브라우저용 anon / publishable(sb_publishable_) 키와 로그인 사용자(authenticated)는
-- 어떤 mogiving 테이블도 직접 읽거나 쓸 수 없고, 어떤 mogiving 함수도 직접 호출할 수 없어야 한다.
-- 여러 번 실행해도 결과가 같다 (Supabase SQL Editor에서 그대로 실행).

do $$
declare
  t record;
  pol record;
  f regprocedure;
begin
  -- 1) 모든 mogiving 테이블: RLS 켜기 + 남아 있는 정책 전부 삭제 + anon/authenticated 권한 회수
  --    service_role은 RLS를 우회하므로 정책이 없어도 앱은 그대로 동작한다
  for t in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relname like 'mogiving\_%'
  loop
    execute format('alter table public.%I enable row level security', t.relname);
    for pol in select policyname from pg_policies where schemaname = 'public' and tablename = t.relname loop
      execute format('drop policy %I on public.%I', pol.policyname, t.relname);
    end loop;
    execute format('revoke all on table public.%I from public, anon, authenticated', t.relname);
    execute format('grant all on table public.%I to service_role', t.relname);
  end loop;

  -- 2) 모든 mogiving 함수: 기본 PUBLIC 실행 권한까지 회수, service_role만 호출
  for f in
    select p.oid::regprocedure
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'mogiving\_%'
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;

  -- 3) 쓰지 않는 호출 제한 카운터 정리 (20261116000000이 운영에 적용되지 않아 남아 있었음)
  for f in
    select p.oid::regprocedure
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'mogiving_rate_limit_hit'
  loop
    execute format('drop function %s', f);
  end loop;
end;
$$;

drop table if exists public.mogiving_rate_limits;

-- 4) 앞으로 public 스키마에 새로 만드는 테이블·함수·시퀀스도 anon/authenticated에 자동으로 열리지 않게
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

notify pgrst, 'reload schema';

-- 확인용: 아래 결과에서 rls=true, policies=0, anon_privs·auth_privs가 비어 있어야 한다
select
  c.relname as table_name,
  c.relrowsecurity as rls,
  (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as policies,
  (select string_agg(privilege_type, ',') from information_schema.role_table_grants g
    where g.table_schema = 'public' and g.table_name = c.relname and g.grantee = 'anon') as anon_privs,
  (select string_agg(privilege_type, ',') from information_schema.role_table_grants g
    where g.table_schema = 'public' and g.table_name = c.relname and g.grantee = 'authenticated') as auth_privs
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p')
order by c.relname;
