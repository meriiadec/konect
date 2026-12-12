create table if not exists public.commercants (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  boutique text not null,
  secteur text not null,
  telephone text not null,
  zone text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.operateurs (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  telephone text not null,
  role text not null,
  zone text not null,
  disponibilite text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.produits (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  prix numeric not null default 0,
  description text,
  categorie text not null default 'autre',
  telephone_commercant text not null default '',
  images text[] not null default '{}',
  statut text not null default 'pending',
  created_at timestamptz not null default now()
);

alter table public.produits
add column if not exists nom text;

alter table public.produits
add column if not exists prix numeric default 0;

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'produits'
      and column_name = 'prix'
      and data_type <> 'numeric'
  ) then
    alter table public.produits
    alter column prix type numeric
    using (
      case
        when nullif(regexp_replace(prix::text, '[^0-9,.-]', '', 'g'), '') is null then 0
        else replace(regexp_replace(prix::text, '[^0-9,.-]', '', 'g'), ',', '.')::numeric
      end
    );
  end if;
end $$;

update public.produits
set prix = 0
where prix is null;

alter table public.produits
add column if not exists description text;

alter table public.produits
add column if not exists categorie text default 'autre';

alter table public.produits
add column if not exists telephone_commercant text default '';

alter table public.produits
add column if not exists images text[] not null default '{}';

alter table public.produits
add column if not exists statut text not null default 'pending';

alter table public.produits
add column if not exists created_at timestamptz not null default now();

alter table public.produits
drop constraint if exists produits_prix_check;

alter table public.produits
add constraint produits_prix_check check (prix >= 0);

alter table public.produits
drop constraint if exists produits_statut_check;

alter table public.produits
add constraint produits_statut_check check (statut in ('pending', 'published', 'rejected'));

update public.produits
set statut = 'published'
where statut is null;

alter table public.commercants enable row level security;
alter table public.operateurs enable row level security;
alter table public.produits enable row level security;

create or replace function public.is_clean_text(value text, min_length integer, max_length integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(value !~ '^\s|\s$' and char_length(value) between min_length and max_length, false);
$$;

create or replace function public.is_benin_phone(value text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(value ~ '^22901[0-9]{8}$', false);
$$;

create or replace function public.are_valid_produit_images(images text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    array_ndims(images) = 1
      and cardinality(images) between 1 and 4
      and not exists (
        select 1
        from unnest(images) as img
        where img is null
          or img !~ '^https?://[A-Za-z0-9.-]+(:[0-9]+)?/storage/v1/object/public/produits/[A-Za-z0-9_-]+\.[a-z0-9]{1,10}$'
      ),
    false
  );
$$;

drop policy if exists "Public insert commercants" on public.commercants;
create policy "Public insert commercants"
on public.commercants for insert
to anon
with check (
  public.is_clean_text(nom, 3, 100)
  and public.is_clean_text(boutique, 2, 100)
  and secteur in ('alimentation', 'electronique', 'mode', 'beaute', 'autre')
  and public.is_benin_phone(telephone)
  and public.is_clean_text(zone, 2, 100)
);

drop policy if exists "Public insert operateurs" on public.operateurs;
create policy "Public insert operateurs"
on public.operateurs for insert
to anon
with check (
  public.is_clean_text(nom, 3, 100)
  and public.is_benin_phone(telephone)
  and role in ('livreur', 'closer', 'prospecteur', 'community')
  and public.is_clean_text(zone, 2, 100)
  and disponibilite in ('temps_plein', 'matin', 'aprem', 'weekend')
);

drop policy if exists "Public insert produits" on public.produits;
create policy "Public insert produits"
on public.produits for insert
to anon
with check (
  statut = 'pending'
  and public.is_clean_text(nom, 2, 120)
  and prix > 0
  and prix <= 1000000000
  and (coalesce(description, '') = '' or public.is_clean_text(description, 1, 1000))
  and categorie in ('alimentation', 'electronique', 'mode', 'beaute', 'maison', 'autre')
  and public.is_benin_phone(telephone_commercant)
  and public.are_valid_produit_images(images)
);

drop policy if exists "Public read published produits" on public.produits;
create policy "Public read published produits"
on public.produits for select
to anon
using (statut = 'published');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('produits', 'produits', true, 3145728, array['image/*'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.is_unreferenced_produit_image(object_name text)
returns boolean
language sql
security definer
set search_path = public
as $$
  select coalesce(object_name, '') <> ''
    and not exists (
      select 1
      from public.produits
      where exists (
        select 1
        from unnest(images) as img
        where right(img, length('/produits/' || object_name)) = '/produits/' || object_name
      )
    );
$$;

drop policy if exists "Public read produits images" on storage.objects;
create policy "Public read produits images"
on storage.objects for select
to anon
using (bucket_id = 'produits');

drop policy if exists "Public insert produits images" on storage.objects;
create policy "Public insert produits images"
on storage.objects for insert
to anon
with check (bucket_id = 'produits');

drop policy if exists "Public delete unreferenced produits images" on storage.objects;
create policy "Public delete unreferenced produits images"
on storage.objects for delete
to anon
using (
  bucket_id = 'produits'
  and created_at > now() - interval '15 minutes'
  and public.is_unreferenced_produit_image(name)
);
