create table public.visitor_origins (
  visitor_id    uuid primary key,
  utm_source    text check (char_length(utm_source)   <= 300),
  utm_medium    text check (char_length(utm_medium)   <= 300),
  utm_campaign  text check (char_length(utm_campaign) <= 300),
  utm_content   text check (char_length(utm_content)  <= 300),
  utm_term      text check (char_length(utm_term)     <= 300),
  fbclid        text check (char_length(fbclid)       <= 500),
  fbc           text check (char_length(fbc)          <= 600),
  fbp           text check (char_length(fbp)          <= 200),
  first_seen_at timestamptz not null default now()
);
grant all on public.visitor_origins to service_role;
alter table public.visitor_origins enable row level security;

create or replace function public.record_visitor_origin(
  p_visitor_id uuid, p_utm_source text, p_utm_medium text, p_utm_campaign text,
  p_utm_content text, p_utm_term text, p_fbclid text, p_fbc text, p_fbp text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_visitor_id is null or (nullif(trim(p_utm_source),'') is null and nullif(trim(p_fbclid),'') is null) then
    return;
  end if;
  insert into visitor_origins(visitor_id, utm_source, utm_medium, utm_campaign, utm_content,
                              utm_term, fbclid, fbc, fbp)
  values (p_visitor_id, left(p_utm_source,300), left(p_utm_medium,300), left(p_utm_campaign,300),
          left(p_utm_content,300), left(p_utm_term,300), left(p_fbclid,500), left(p_fbc,600), left(p_fbp,200))
  on conflict (visitor_id) do nothing;
end $$;
revoke all on function public.record_visitor_origin(uuid,text,text,text,text,text,text,text,text) from public;
grant execute on function public.record_visitor_origin(uuid,text,text,text,text,text,text,text,text) to anon, authenticated;

create or replace function public.apply_visitor_origin(p_visitor_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare v visitor_origins%rowtype; n int;
begin
  if auth.uid() is null or p_visitor_id is null then return false; end if;
  select * into v from visitor_origins
   where visitor_id = p_visitor_id and first_seen_at > now() - interval '30 days';
  if not found then return false; end if;
  update profiles set
    utm_source = v.utm_source, utm_medium = v.utm_medium, utm_campaign = v.utm_campaign,
    utm_content = v.utm_content, utm_term = v.utm_term,
    meta_fbclid = coalesce(meta_fbclid, v.fbclid), meta_fbc = coalesce(meta_fbc, v.fbc),
    meta_fbp = coalesce(meta_fbp, v.fbp),
    meta_click_captured_at = coalesce(meta_click_captured_at, v.first_seen_at)
  where user_id = auth.uid()
    and nullif(utm_source,'') is null and utm_campaign is null and meta_fbclid is null;
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke all on function public.apply_visitor_origin(uuid) from public;
grant execute on function public.apply_visitor_origin(uuid) to authenticated;