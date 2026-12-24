-- The iPhone app reports platform 'ios-app' (src/telemetry.js: `${Capacitor.getPlatform()}-app`).
-- Widen the platform check so its rows are accepted.
alter table public.play_events drop constraint if exists play_events_platform_check;
alter table public.play_events
  add constraint play_events_platform_check
  check (platform in ('web', 'pwa', 'android-app', 'ios-app'));
