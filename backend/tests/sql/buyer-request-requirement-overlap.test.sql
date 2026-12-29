\set ON_ERROR_STOP on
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
