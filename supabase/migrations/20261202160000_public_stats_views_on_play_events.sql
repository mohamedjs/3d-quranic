-- 2026-12-02: the dashboard views the owner knows now read the anonymous public.play_events (old public.events is kept as history).
drop view if exists public.stats_daily, public.stats_devices, public.stats_countries, public.recent_crashes, public.stats_funnel;

create view public.stats_daily with (security_invoker = true) as
  select (created_at at time zone 'Africa/Cairo')::date as day,
         count(*) filter (where kind = 'visit')                               as visits,
         count(*) filter (where kind = 'visit' and new_today)                 as players,
         count(*) filter (where kind = 'visit' and new_today and seen_before) as returning_players,
         count(*) filter (where kind = 'start')                               as stories_started,
         count(*) filter (where kind = 'story')                               as stories_finished,
         count(*) filter (where kind = 'crash')                               as crashes
  from public.play_events group by 1 order by 1 desc;

create view public.stats_devices with (security_invoker = true) as
  select device_class as device, os_family as os, platform,
         count(*) filter (where new_today) as players, count(*) as visits
  from public.play_events where kind = 'visit'
  group by 1, 2, 3 order by 4 desc, 5 desc;

create view public.stats_countries with (security_invoker = true) as
  select coalesce(country, '?') as country,
         count(*) filter (where new_today) as players, count(*) as visits
  from public.play_events where kind = 'visit'
  group by 1 order by 2 desc, 3 desc;

create view public.recent_crashes with (security_invoker = true) as
  select created_at, country, device_class as device, os_family as os, platform, quality, app_version, detail as message
  from public.play_events where kind = 'crash' order by created_at desc limit 200;

create view public.stats_funnel with (security_invoker = true) as
  with s as (
    select launch_id, (min(created_at) at time zone 'Africa/Cairo')::date as day,
           bool_or(kind = 'visit') v, bool_or(kind = 'ready') r, bool_or(kind = 'start') st, bool_or(kind = 'story') f,
           max(num) filter (where kind = 'time') as sec, max(num) filter (where kind = 'ready') as load_ms
    from public.play_events where launch_id is not null group by launch_id)
  select day, count(*) as sessions,
         count(*) filter (where r) as loaded, count(*) filter (where st) as started_story, count(*) filter (where f) as finished_story,
         round(avg(sec) filter (where sec is not null) / 60.0, 1) as avg_minutes,
         round((percentile_cont(0.5) within group (order by load_ms) filter (where load_ms is not null) / 1000.0)::numeric, 1) as median_load_s
  from s group by day order by day desc;

revoke all on public.stats_daily, public.stats_devices, public.stats_countries, public.recent_crashes, public.stats_funnel from anon, authenticated, public;
