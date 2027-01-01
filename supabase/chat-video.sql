alter table public.promotion_queue
 drop constraint promotion_queue_platform_check,
 add constraint promotion_queue_platform_check check(platform in ('telegram','instagram','threads','youtube','vk')),
 add column chat_source bigint;
create unique index promotion_chat_once on public.promotion_queue(owner_id,chat_source,platform)
 where chat_source is not null;
