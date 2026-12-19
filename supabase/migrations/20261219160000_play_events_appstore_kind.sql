-- App Store card on iPhone/iPad: shown / tap / close
alter table public.play_events drop constraint if exists play_events_kind_check;
alter table public.play_events add constraint play_events_kind_check
  check (kind in ('visit','ready','start','story','time','crash','appstore'));
