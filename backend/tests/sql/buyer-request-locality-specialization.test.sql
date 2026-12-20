\set ON_ERROR_STOP on
DO $$
DECLARE terms text[];
BEGIN
  terms := public.urbanleads_buyer_request_requirement_terms(
    'Need an appointment with a dentist in Pune', 'Pune, Maharashtra'
  );
  IF 'pune' = ANY(terms) THEN
    RAISE EXCEPTION 'Locality leaked into requirement relevance terms: %', terms;
  END IF;
  IF public.urbanleads_buyer_request_specialization_matches(
    'construction', 'Need commercial construction for an office building',
    'Construction services; building homes and flats'
  ) THEN
    RAISE EXCEPTION 'Generic construction must not match commercial construction';
  END IF;
  IF NOT public.urbanleads_buyer_request_specialization_matches(
    'construction', 'Need commercial construction for an office building',
    'Commercial construction; office buildings'
  ) THEN
    RAISE EXCEPTION 'Explicit commercial specialization should pass';
  END IF;
  IF public.urbanleads_buyer_request_specialization_matches(
    'painting service', 'Need painting service in Pune',
    'Construction services; building homes and flats'
  ) THEN
    RAISE EXCEPTION 'Unrelated painting service must not match';
  END IF;
  IF NOT public.urbanleads_buyer_request_specialization_matches(
    'home construction', 'Need a contractor to build a 2BHK house in Pune',
    'Construction services; building homes and flats'
  ) THEN
    RAISE EXCEPTION 'Generic home construction should remain eligible';
  END IF;
END $$;
