# 009 — Anonymous visit tracking that works again
Status: Approved (option B, new project) and implemented on branch `visit-tracking` (2026-12-02). Project `rehla-ma3-alquran-stats` (javoxzrotbyapdfwbrjk). Not deployed yet.

## 1. What was found (2026-12-02)
- The game already has telemetry: `src/telemetry.js`, imported from `src/main.jsx`, called from `World.jsx`
  (ready), `game.js` (story start / story finished) and `Game.jsx` (crash). It POSTs rows to
  `https://jyxlaiyiymcahxjlwyzi.supabase.co/rest/v1/events` (README: project `rehla-ma3-alquran`, eu-central-1).
- URL and publishable key are hard-coded in `src/telemetry.js`. No `VITE_SUPABASE_*` variables exist; `.env` holds
  only unrelated keys; the GitHub Pages workflow needs no env vars. The live bundle (`assets/index-*.js`) contains
  the telemetry code.
- **The project host does not exist any more**: `jyxlaiyiymcahxjlwyzi.supabase.co` returns NXDOMAIN on 8.8.8.8 and
  1.1.1.1. A known *paused* project of the owner (`hwwshobdufqgpqbvwdyw`) also returns NXDOMAIN, while the active
  one (`mindspace`) resolves. So the game project is **paused or deleted** — it can't be told apart from outside.
- Consequence: every visit / start / story / time / crash row from the website and the Android app is silently lost
  (the code swallows errors by design). Opening the live game in a browser: the request to Supabase fails
  ("Failed to fetch").
- Neither Supabase connector in this environment can see the project: `supabase` is linked to `mindspace`; the
  second connector lists 4 projects in org `nnelopboncmbctiftntf` (mindspace active; mohamedjs's Project, 7alm,
  quranic-arabic inactive). The project lives in another Supabase account/org.
- The table schema, trigger, RLS and the views (`stats_daily`, `stats_devices`, `stats_countries`,
  `recent_crashes`) were never committed to the repo, so RLS could not be verified and must be rebuilt.
- **Privacy problem in the current design** (game for ages 6–11, marketed "no sign-up, no ads"):
  a database trigger stores the **IP address** and raw user agent; every row carries a **persistent `visitor_id`**
  from localStorage; GPU string + phone model + screen + memory + cores + UA form a device fingerprint; `referrer`
  keeps the full URL (can carry click ids); `page` includes `location.search`. `public/privacy.html` even tells
  parents the IP is logged. This should not be restored as it was.

## 2. Owner decision needed first
A. **Restore the old project** — sign in to the Supabase account that owns `rehla-ma3-alquran`, press *Restore*
   (if it was paused). Old rows contain IPs: drop the `ip` and `user_agent` columns there (or wipe the table).
B. **New project (recommended)** — create `rehla-ma3-alquran-stats` in eu-central-1 in org `nnelopboncmbctiftntf`
   (the one the connector sees, so Claude can check it later). The free plan allows 2 active projects; `mindspace`
   uses one. Note: free projects pause after about a week without activity, which is likely what happened here.

Either way the schema below replaces the old one.

## 3. What to record (no personal data)
One table `public.events`, insert-only for the public key. **No IP, no user agent, no persistent id, no GPU/model/
screen, no full URLs.**

| column | type | note |
|---|---|---|
| id | bigint identity | |
| created_at | timestamptz default now() | |
| kind | text | `visit` · `ready` · `start` · `story` · `time` · `crash` |
| story_id | text ≤ 64 | for `start` / `story` |
| launch_id | uuid | random per page load, kept only in memory — links start→finish inside one launch |
| new_today | boolean | `visit` only: first launch on this device today (a local date flag, no id sent) |
| seen_before | boolean | `visit` only: the device had played on an earlier day |
| platform | text | `web` · `pwa` · `android-app` |
| device_class | text | `phone` · `tablet` · `desktop` |
| os_family | text | `android` · `ios` · `windows` · `macos` · `linux` · `chromeos` · `other` (no versions) |
| lang | text ≤ 8 | game language |
| quality | text ≤ 12 | graphics level |
| app_version | text ≤ 40 | |
| referrer_host | text ≤ 80 | host only, e.g. `www.facebook.com`, `l.instagram.com` — answers "which post brought them" |
| country | char(2) | set by a trigger from the `cf-ipcountry` request header; the IP is never read or stored |
| num | int | `ready`: load ms · `time`: active seconds · `story`: stories done |
| detail | text ≤ 300 | `story`: difficulty · `crash`: short message + where (no stack) |

Daily unique devices = `count(*) where kind='visit' and new_today`. No identifier leaves the device.

## 4. Database (migration, after approval)
```sql
create table public.events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('visit','ready','start','story','time','crash')),
  story_id text check (char_length(story_id) <= 64),
  launch_id uuid,
  new_today boolean, seen_before boolean,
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
alter table public.events enable row level security;
revoke all on public.events from anon, authenticated;
grant insert on public.events to anon;
create policy "anon can insert" on public.events for insert to anon with check (true);
-- no select/update/delete policy → the public key can't read or change anything

create function public.events_country() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.country := upper(left(coalesce(current_setting('request.headers', true)::json->>'cf-ipcountry', ''), 2));
  if new.country = '' or new.country = 'XX' then new.country := null; end if;
  new.created_at := now();
  return new;
end $$;
create trigger events_country before insert on public.events for each row execute function public.events_country();

-- read side: a schema the API does not expose; views only for the owner (dashboard / connector)
create schema stats;
revoke all on schema stats from anon, authenticated, public;
create view stats.daily as
  select created_at::date as day,
         count(*) filter (where kind='visit')                  as launches,
         count(*) filter (where kind='visit' and new_today)    as devices,
         count(*) filter (where kind='visit' and seen_before and new_today) as returning_devices,
         count(*) filter (where kind='start')                  as stories_started,
         count(*) filter (where kind='story')                  as stories_finished,
         round(avg(num) filter (where kind='time'))            as avg_play_sec
  from public.events group by 1 order by 1 desc;
create view stats.stories as
  select story_id, count(*) filter (where kind='start') started, count(*) filter (where kind='story') finished
  from public.events where story_id is not null group by 1 order by 2 desc;
create view stats.sources as
  select created_at::date day, coalesce(referrer_host,'(direct)') source, count(*) launches
  from public.events where kind='visit' group by 1,2 order by 1 desc, 3 desc;
create view stats.crashes as
  select created_at, app_version, platform, os_family, detail from public.events where kind='crash' order by 1 desc limit 200;
```
Retention: a monthly `pg_cron` job (or manual) `delete from public.events where created_at < now() - interval '12 months'`
— matches the 12-month promise in the privacy page.

## 5. Code changes (after approval) — only these files
```
src/telemetry.js      new URL + new publishable key; send only the §3 fields; drop visitor_id, gpu, model,
                      screen, memory, cores, page; referrer → host only; new_today/seen_before from a local date flag
                      (remove the old `quran-journey-visitor` key from localStorage)
src/game/systems/game.js   trackStart/trackStory pass story_id + difficulty only (no other change)
public/privacy.html   Arabic + English: remove the IP and device-details lines; say "country only, no IP saved"
README.md             "Play statistics" section rewritten to match
```
No new dependency (plain `fetch`, as now). No env vars needed.

## 6. Verification
1. Anon key: `POST /rest/v1/events` → 201; `GET /rest/v1/events` → empty/denied; `GET /rest/v1/stats.daily`
   not reachable (schema not exposed). Security + performance advisors clean.
2. Local build with `localStorage['quran-journey-telemetry']='1'`: visit, ready, start, story, time rows appear,
   with no extra columns.
3. After merge to `main` (deploys GitHub Pages and Railway): open https://mohamedjs.github.io/3d-quranic/ once,
   see the POST return 201 and the new row in `stats.daily`.
4. Android app keeps sending to the dead project until a new build is released — schedule an app update.

## 7. Reading the numbers (owner)
`select * from stats.daily limit 14;` · `select * from stats.stories;` · `select * from stats.sources where day > now()-interval '7 days';`
in the Supabase SQL editor, or ask Claude (connector linked to the project).
