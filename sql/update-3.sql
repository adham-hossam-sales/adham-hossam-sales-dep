-- Sales Desk update 3: let the login page show your system name and logo
drop policy if exists settings_brand_public on public.settings;
create policy settings_brand_public on public.settings for select to anon, authenticated using (key = 'brand');
grant select on public.settings to anon;
insert into public.settings(key, value) values ('brand', '{"name":"Sales Department","sub":"Adham Hossam","logo":""}') on conflict (key) do nothing;
