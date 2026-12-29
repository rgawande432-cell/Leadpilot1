\set ON_ERROR_STOP on

-- Isolated PostgreSQL contract test for the exact eligibility helper introduced by
-- 20261229100000_require_buyer_requirement_overlap.sql. The full production migration
-- is not applied to this disposable database because its application tables are not seeded.
CREATE OR REPLACE FUNCTION public.urbanleads_buyer_request_match_eligible(
  p_category_hits integer,
  p_min_category_hits integer,
  p_requirement_hits integer
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path TO 'pg_catalog'
AS $eligibility$
  SELECT coalesce(p_category_hits, 0) >= greatest(1, coalesce(p_min_category_hits, 1))
     AND coalesce(p_requirement_hits, 0) >= 1;
$eligibility$;
DO $$
BEGIN
  IF public.urbanleads_buyer_request_match_eligible(2, 2, 0) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Category and locality alone must not qualify without requirement overlap';
  END IF;
  IF public.urbanleads_buyer_request_match_eligible(1, 2, 3) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Requirement overlap must not bypass the category threshold';
  END IF;
  IF public.urbanleads_buyer_request_match_eligible(2, 2, 1) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'A category-qualified business with requirement overlap should qualify';
  END IF;
  IF public.urbanleads_buyer_request_match_eligible(NULL, 1, 1) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Null category evidence must fail closed';
  END IF;
  IF public.urbanleads_buyer_request_match_eligible(1, 1, NULL) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Null requirement evidence must fail closed';
  END IF;
END
$$;
