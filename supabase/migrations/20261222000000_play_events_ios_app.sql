-- The iPhone/iPad app reports itself as 'ios-app' (telemetry.js): allow it next to 'android-app'.
alter table public.play_events drop constraint if exists play_events_platform_check;
alter table public.play_events add constraint play_events_platform_check
  check (platform in ('web','pwa','android-app','ios-app'));
