-- Wake the existing reminder handler only when a user has scheduled a reminder.
create table if not exists public.reminder_ticks(
  ticket uuid primary key default gen_random_uuid(),
  issued_at timestamptz not null default now()
);
alter table public.reminder_ticks enable row level security;
revoke all on public.reminder_ticks from anon, authenticated, public;
grant select, delete on public.reminder_ticks to service_role;

create or replace function public.dnevnik_tick_reminders() returns void
language plpgsql set search_path='' as $$
declare
  local_now timestamp := now() at time zone 'Europe/Moscow';
  nonce uuid;
begin
  delete from public.reminder_ticks where issued_at<now()-interval '2 minutes';
  if not exists (
    select 1 from public.reminders where active is true and (
      (type='once' and is_sent is false and remind_at<=now())
      or (coalesce(type,'daily')='daily' and last_sent_date is distinct from local_now::date
          and local_now::date+cron_time between local_now - interval '15 minutes' and local_now)
    )
  ) then return; end if;
  insert into public.reminder_ticks default values returning ticket into nonce;
  perform net.http_post(url:='https://larpixbot.vercel.app/api/cron/dispatch',
    body:=jsonb_build_object('ticket',nonce), timeout_milliseconds:=55000);
end $$;
revoke all on function public.dnevnik_tick_reminders() from public,anon,authenticated;
select cron.schedule('dnevnik-reminders','* * * * *','select public.dnevnik_tick_reminders()');
