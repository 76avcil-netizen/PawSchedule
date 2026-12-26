begin;
create schema paw_private;
revoke all on schema paw_private from public, anon, authenticated;
create table paw_private.activity (
  sid uuid primary key references auth.sessions(id) on delete cascade,
  seen timestamptz not null default now()
);
alter table paw_private.activity enable row level security;

revoke all on all tables in schema paw_private from public, anon, authenticated;

create function paw_private.touch() returns boolean
language plpgsql security definer set search_path='' as $$
declare s uuid:=(auth.jwt()->>'session_id')::uuid;
begin
  if not exists(
    select 1 from auth.sessions a join auth.users u on u.id=a.user_id
    where a.id=s and u.id=auth.uid() and u.email_confirmed_at is not null
      and not u.is_anonymous and a.created_at>now()-interval '8 hours'
      and (a.not_after is null or a.not_after>now())
      and (u.banned_until is null or u.banned_until<=now())
  ) then return false; end if;
  insert into paw_private.activity(sid) values(s)
    on conflict(sid) do update set seen=now()
    where paw_private.activity.seen>now()-interval '30 minutes';
  return found;
end $$;
create function paw_private.owner_id() returns uuid
language sql stable security definer set search_path='' as $$
  select a.user_id from paw_private.activity p join auth.sessions a on p.sid=a.id
    where p.sid=(auth.jwt()->>'session_id')::uuid and a.user_id=auth.uid()
    and a.created_at>now()-interval '8 hours' and p.seen>now()-interval '30 minutes'
$$;
revoke all on all functions in schema paw_private from public, anon, authenticated;
grant usage on schema paw_private to authenticated;
grant execute on function paw_private.touch(),paw_private.owner_id() to authenticated;

create function public.paw_touch() returns boolean language sql security invoker
  set search_path='' as $$ select paw_private.touch() $$;
revoke all on function public.paw_touch() from public,anon,authenticated;
grant execute on function public.paw_touch() to authenticated;

create table public.paw_appointments(
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day date not null check(day between date '2000-01-01' and date '2099-12-31'),
  time text not null check(time ~ '^(0[89]|1[0-9]|20):00$'),
  dog text not null check(length(trim(dog)) between 1 and 24 and dog!~'[[:cntrl:]]'),
  lesson text not null check(lesson in ('Temel itaat','Tasma eğitimi','Yavru eğitimi','Sosyalleşme')),
  unique(owner,day,time)
);
alter table public.paw_appointments enable row level security;
revoke all on public.paw_appointments from public,anon,authenticated;
grant select,delete,insert(day,time,dog,lesson),update(day,time,dog,lesson) on public.paw_appointments to authenticated;
create policy paw_own on public.paw_appointments for all to authenticated
using (owner=(select paw_private.owner_id())) with check (owner=(select paw_private.owner_id()));
commit;
