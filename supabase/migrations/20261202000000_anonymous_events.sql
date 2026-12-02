-- Superseded on 2026-12-02 by 20261202120000_play_events_old_project.sql (the game moved back to project jyxlaiyiymcahxjlwyzi).
-- Anonymous play events for Quran Journey (project rehla-ma3-alquran-stats, javoxzrotbyapdfwbrjk).
-- Applied 2026-12-02. No IP, no user agent, no persistent id. The public key can only INSERT.
create table public.events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('visit','ready','start','story','time','crash')),
  story_id text check (char_length(story_id) <= 64),
  launch_id uuid,
  new_today boolean,
  seen_before boolean,
  platform text check (platform in ('web','pwa','android-app')),
  device_class text check (device_class in ('phone','tablet','desktop')),
  os_family text check (os_family in ('android','ios','windows','macos','linux','chromeos','other')),
  lang text check (char_length(lang) <= 8),
  quality text check (char_length(quality) <= 12),
  app_version text check (char_length(app_version) <= 40),
  referrer_host text check (char_length(referrer_host) <= 80),
  country char(2),
  num int check (num between 0 and 86400000),
  detail text check (char_length(detail) <= 300)
);
comment on table public.events is 'Anonymous play events from Quran Journey. No IP, no user agent, no persistent id. Public key: insert only.';
create index events_created_at_idx on public.events (created_at);

alter table public.events enable row level security;
revoke all on public.events from anon, authenticated, public;
grant insert on public.events to anon;
create policy "anon can insert events" on public.events for insert to anon with check (kind is not null);

-- stamps the server time and a 2-letter country from Cloudflare's header; the IP is never read
create function public.events_stamp() returns trigger language plpgsql set search_path = '' as $$
declare c text;
begin
  c := upper(left(coalesce(current_setting('request.headers', true)::json->>'cf-ipcountry', ''), 2));
  new.country := case when c ~ '^[A-Z]{2}$' and c <> 'XX' and c <> 'T1' then c else null end;
  new.created_at := now();
  return new;
end $$;
revoke execute on function public.events_stamp() from public, anon, authenticated;
create trigger events_stamp before insert on public.events for each row execute function public.events_stamp();

-- read side: a schema the API does not expose (owner only, via dashboard / SQL)
create schema stats;
revoke all on schema stats from public, anon, authenticated;

create view stats.daily as
  select (created_at at time zone 'Africa/Cairo')::date as day,
         count(*) filter (where kind = 'visit')                                 as launches,
         count(*) filter (where kind = 'visit' and new_today)                   as devices,
         count(*) filter (where kind = 'visit' and new_today and seen_before)   as returning_devices,
         count(*) filter (where kind = 'start')                                 as stories_started,
         count(*) filter (where kind = 'story')                                 as stories_finished,
         round(avg(num) filter (where kind = 'time'))                           as avg_play_sec,
         count(*) filter (where kind = 'crash')                                 as crashes
  from public.events group by 1 order by 1 desc;

create view stats.stories as
  select story_id,
         count(*) filter (where kind = 'start') as started,
         count(*) filter (where kind = 'story') as finished
  from public.events where story_id is not null group by 1 order by 2 desc;

create view stats.sources as
  select (created_at at time zone 'Africa/Cairo')::date as day, coalesce(referrer_host, '(direct)') as source, count(*) as launches
  from public.events where kind = 'visit' group by 1, 2 order by 1 desc, 3 desc;

create view stats.audience as
  select (created_at at time zone 'Africa/Cairo')::date as day, platform, device_class, os_family, lang, country, count(*) as launches
  from public.events where kind = 'visit' group by 1,2,3,4,5,6 order by 1 desc, 7 desc;

create view stats.crashes as
  select created_at, app_version, platform, os_family, detail
  from public.events where kind = 'crash' order by created_at desc limit 200;

-- retention: 12 months (privacy page promise)
create extension if not exists pg_cron;
select cron.schedule('events-retention-12-months', '0 3 1 * *', $$delete from public.events where created_at < now() - interval '12 months'$$);
