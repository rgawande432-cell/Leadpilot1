-- Canonicalize common consumer category variants so singular/plural and
-- residential size labels match opted-in business service profiles.
-- This only improves category-token equivalence; location, opt-in and
-- minimum category coverage checks remain enforced by the request matcher.

create or replace function public.urbanleads_buyer_request_terms(
  p_text text,
  p_min_length integer default 2,
  p_limit integer default 40,
  p_stopwords text[] default '{}'::text[]
)
returns text[]
language sql
immutable
set search_path to 'public'
as $function$
  with raw_terms as (
    select lower(term) as raw_term, ordinality
    from regexp_split_to_table(
      replace(coalesce(p_text, ''), '-', ' '),
      '[[:space:][:cntrl:]]+'
    ) with ordinality as terms(term, ordinality)
  ),
  canonical_terms as (
    select
      case
        when raw_term ~ '^[1-4]bhk$'
          or raw_term in ('1rk', '2rk', 'flat', 'flats', 'apartment', 'apartments')
          then 'flat'
        when raw_term = 'residential'\n          and coalesce(p_text, '') ~* '\\mresidential\\M.*\\m(flat|flats|apartment|apartments)\\M'\n          then 'flat'\n        when raw_term in ('home', 'homes', 'house', 'houses', 'residence', 'residences')
          then 'home'
        when raw_term in ('property', 'properties')
          then 'property'
        when raw_term in ('service', 'services')
          then 'service'
        when raw_term in ('shoe', 'shoes', 'footwear', 'sneaker', 'sneakers')
          then 'shoe'
        when raw_term in ('sofa', 'sofas', 'couch', 'couches')
          then 'sofa'
        when raw_term in ('phone', 'phones', 'mobile', 'mobiles', 'smartphone', 'smartphones')
          then 'phone'
        when raw_term in ('laptop', 'laptops', 'notebook', 'notebooks')
          then 'laptop'
        when raw_term in ('camera', 'cameras')
          then 'camera'
        when raw_term in ('clinic', 'clinics')
          then 'clinic'
        when raw_term in ('restaurant', 'restaurants')
          then 'restaurant'
        when raw_term in ('dentist', 'dentists')
          then 'dentist'
        when raw_term in ('plumber', 'plumbers')
          then 'plumber'
        when raw_term in ('electrician', 'electricians')
          then 'electrician'
        when raw_term in ('builder', 'builders', 'contractor', 'contractors')
          then 'contractor'
        when raw_term ~ 'ies$'
          then left(raw_term, length(raw_term) - 3) || 'y'
        when raw_term ~ 's$'
          and length(raw_term) > 3
          and raw_term not in (
            'business', 'glass', 'class', 'news', 'series', 'species',
            'analysis', 'process', 'address', 'electronics', 'access'
          )
          then left(raw_term, length(raw_term) - 1)
        else raw_term
      end as term,
      ordinality
    from raw_terms
  ),
  deduplicated as (
    select term, min(ordinality) as first_ordinal
    from canonical_terms
    where length(term) >= greatest(1, p_min_length)
      and term <> all(coalesce(p_stopwords, '{}'::text[]))
    group by term
  ),
  limited as (
    select term, first_ordinal
    from deduplicated
    order by first_ordinal
    limit greatest(1, least(p_limit, 100))
  )
  select coalesce(array_agg(term order by first_ordinal), '{}'::text[])
  from limited;
$function$;
