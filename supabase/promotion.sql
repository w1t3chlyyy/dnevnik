create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
create table public.promotion_queue (
 id uuid primary key default gen_random_uuid(),
 owner_id bigint not null,
 platform text not null check(platform in ('telegram','instagram','threads')),
 destination text not null, profile_id text not null,
 payload jsonb, container text, ticket uuid,
 scheduled_at timestamptz not null,
 due_at timestamptz not null,
 updated_at timestamptz default now() not null,
 status text not null default 'pending' check(status in ('pending','running','published','cancelled','failed','unknown')),
 result text
);
alter table public.promotion_queue enable row level security;
revoke all on public.promotion_queue from anon,authenticated,public;
grant select,insert,update on public.promotion_queue to service_role;
create index promotion_due on public.promotion_queue(due_at) where status='pending';
create index promotion_owner on public.promotion_queue(owner_id,scheduled_at);
create function public.dnevnik_dispatch_promotion() returns void language plpgsql set search_path='' as $$
declare job record;
begin
 update public.promotion_queue set status='unknown',payload=null,ticket=null,result='Проверь публикацию на площадке',updated_at=now()
 where status='running' and updated_at<now()-interval '3 minutes';
 update public.promotion_queue set status='failed',payload=null,ticket=null,result='Время отправки истекло',updated_at=now()
 where status='pending' and scheduled_at<now()-interval '30 minutes';
 for job in
 update public.promotion_queue set ticket=gen_random_uuid(),due_at=now()+interval '90 seconds'
 where id in (select id from public.promotion_queue where status='pending' and due_at<=now() order by due_at limit 5 for update skip locked)
 returning id,ticket
 loop
 perform net.http_post(url:='https://dnevnik-nine.vercel.app/api/promotion/dispatch',
 body:=jsonb_build_object('id',job.id,'ticket',job.ticket),timeout_milliseconds:=65000);
 end loop;
end $$;
revoke all on function public.dnevnik_dispatch_promotion() from public,anon,authenticated;
select cron.schedule('dnevnik-promotion','* * * * *','select public.dnevnik_dispatch_promotion()');
