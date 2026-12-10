DO $$
BEGIN
  -- Equivalent service names converge on one canonical category token.
  IF public.urbanleads_normalize_category('AC repair') <> 'airconditioning' THEN
    RAISE EXCEPTION 'AC repair did not normalize to airconditioning';
  END IF;
  IF public.urbanleads_normalize_category('HVAC service') <> 'airconditioning' THEN
    RAISE EXCEPTION 'HVAC service did not normalize to airconditioning';
  END IF;
  IF public.urbanleads_normalize_category('Air conditioner repair') <> 'airconditioning' THEN
    RAISE EXCEPTION 'Air conditioner repair did not normalize to airconditioning';
  END IF;

  IF public.urbanleads_normalize_category('smartphone repair') <> 'mobilephone' THEN
    RAISE EXCEPTION 'Smartphone repair did not normalize to mobilephone';
  END IF;
  IF public.urbanleads_normalize_category('cell phone service') <> 'mobilephone' THEN
    RAISE EXCEPTION 'Cell phone service did not normalize to mobilephone';
  END IF;
  IF public.urbanleads_normalize_category('mobile repair') <> 'mobilephone' THEN
    RAISE EXCEPTION 'Mobile repair did not normalize to mobilephone';
  END IF;

  IF public.urbanleads_normalize_category('sofa') <> 'furniture' THEN
    RAISE EXCEPTION 'Sofa did not normalize to furniture';
  END IF;
  IF public.urbanleads_normalize_category('wardrobe') <> 'furniture' THEN
    RAISE EXCEPTION 'Wardrobe did not normalize to furniture';
  END IF;

  -- Adjacent but distinct categories must not collapse into the same group.
  IF public.urbanleads_normalize_category('interior design') =
     public.urbanleads_normalize_category('furniture') THEN
    RAISE EXCEPTION 'Interior design must remain distinct from furniture';
  END IF;
  IF public.urbanleads_normalize_category('automobile repair') =
     public.urbanleads_normalize_category('mobile repair') THEN
    RAISE EXCEPTION 'Automobile repair must remain distinct from mobile-phone repair';
  END IF;
END $$;
