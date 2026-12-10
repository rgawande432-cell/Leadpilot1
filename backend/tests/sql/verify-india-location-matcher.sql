DO $$
BEGIN
  -- City-only profiles match an exact city in a fuller buyer location.
  IF NOT public.urbanleads_location_matches('Pune, Maharashtra, India', 'Pune, Maharashtra') THEN
    RAISE EXCEPTION 'Expected Pune city profile to match a fuller Pune buyer location';
  END IF;

  -- Locality-level buyer requests can match a city-only opted-in business.
  IF NOT public.urbanleads_location_matches('Baner, Pune, Maharashtra, India', 'Pune, Maharashtra, India') THEN
    RAISE EXCEPTION 'Expected Baner locality request to match a Pune city profile';
  END IF;

  -- Different cities in the same state must not cross-match.
  IF public.urbanleads_location_matches('Pune, Maharashtra, India', 'Mumbai, Maharashtra, India') THEN
    RAISE EXCEPTION 'Different cities in Maharashtra must not match';
  END IF;

  -- Different states must not cross-match, even where city tokens are reused.
  IF public.urbanleads_location_matches('Aurangabad, Maharashtra, India', 'Aurangabad, Bihar, India') THEN
    RAISE EXCEPTION 'Different states must not match';
  END IF;

  -- State/country-only values are not sufficient evidence of a local match.
  IF public.urbanleads_location_matches('Maharashtra, India', 'Maharashtra, India') THEN
    RAISE EXCEPTION 'State-only locations must not qualify as a city/locality match';
  END IF;

  -- A different locality within the same city must not match when both sides
  -- explicitly provide locality and city components.
  IF public.urbanleads_location_matches('Baner, Pune, Maharashtra, India', 'Kothrud, Pune, Maharashtra, India') THEN
    RAISE EXCEPTION 'Different explicit localities must not match';
  END IF;
END $$;
