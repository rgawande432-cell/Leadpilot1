DO $$
BEGIN
  -- Equivalent service names converge on one canonical category token.
  IF public.urbanleads_normalize_category('AC repair') <> 'airconditioning' THEN
    RAISE EXCEPTION 'AC repair did not normalize to airconditioning';
  END IF;
  IF public.urbanleads_normalize_category('AC service') <> 'airconditioning' THEN
    RAISE EXCEPTION 'AC service did not normalize to airconditioning';
  END IF;
  IF public.urbanleads_normalize_category('AC') <> 'airconditioning' THEN
    RAISE EXCEPTION 'Standalone AC did not normalize to airconditioning';
  END IF;
  IF public.urbanleads_normalize_category('AC technician') <> 'airconditioning' THEN
    RAISE EXCEPTION 'AC technician did not normalize to airconditioning';
  END IF;
  IF public.urbanleads_normalize_category('AC installation') <> 'airconditioning' THEN
    RAISE EXCEPTION 'AC installation did not normalize to airconditioning';
  END IF;
  IF public.urbanleads_normalize_category('Back Office AC installation') <> 'back office airconditioning' THEN
    RAISE EXCEPTION 'AC installation alias must preserve surrounding category words';
  END IF;
  IF public.urbanleads_normalize_category('Back Office Furniture') <> 'back office furniture' THEN
    RAISE EXCEPTION 'AC alias must not match the substring inside Back Office';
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

  -- Expanded Indian service and retail terminology.
  IF public.urbanleads_normalize_category('civil contractor') <> 'construction' THEN
    RAISE EXCEPTION 'Civil contractor did not normalize to construction';
  END IF;
  IF public.urbanleads_normalize_category('building construction service') <> 'construction' THEN
    RAISE EXCEPTION 'Building construction service did not normalize to construction';
  END IF;
  IF public.urbanleads_normalize_category('electrician') <> 'electrical' THEN
    RAISE EXCEPTION 'Electrician did not normalize to electrical';
  END IF;
  IF public.urbanleads_normalize_category('electrical wiring service') <> 'electrical' THEN
    RAISE EXCEPTION 'Electrical wiring service did not normalize to electrical';
  END IF;
  IF public.urbanleads_normalize_category('plumber') <> 'plumbing' THEN
    RAISE EXCEPTION 'Plumber did not normalize to plumbing';
  END IF;
  IF public.urbanleads_normalize_category('pipe fitting') <> 'plumbing' THEN
    RAISE EXCEPTION 'Pipe fitting did not normalize to plumbing';
  END IF;
  IF public.urbanleads_normalize_category('fridge repair') <> 'appliances' THEN
    RAISE EXCEPTION 'Fridge repair did not normalize to appliances';
  END IF;
  IF public.urbanleads_normalize_category('washing machine service') <> 'appliances' THEN
    RAISE EXCEPTION 'Washing machine service did not normalize to appliances';
  END IF;
  IF public.urbanleads_normalize_category('car repair') <> 'automotive' THEN
    RAISE EXCEPTION 'Car repair did not normalize to automotive';
  END IF;
  IF public.urbanleads_normalize_category('bike service') <> 'automotive' THEN
    RAISE EXCEPTION 'Bike service did not normalize to automotive';
  END IF;
  IF public.urbanleads_normalize_category('apparel') <> 'clothing' THEN
    RAISE EXCEPTION 'Apparel did not normalize to clothing';
  END IF;
  IF public.urbanleads_normalize_category('readymade garments') <> 'clothing' THEN
    RAISE EXCEPTION 'Readymade garments did not normalize to clothing';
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

  IF public.urbanleads_normalize_category('architecture') =
     public.urbanleads_normalize_category('construction') THEN
    RAISE EXCEPTION 'Architecture must remain distinct from construction';
  END IF;
  IF public.urbanleads_normalize_category('tailoring') =
     public.urbanleads_normalize_category('clothing') THEN
    RAISE EXCEPTION 'Tailoring must remain distinct from clothing retail';
  END IF;
  IF public.urbanleads_normalize_category('air conditioning repair') =
     public.urbanleads_normalize_category('appliance repair') THEN
    RAISE EXCEPTION 'HVAC must remain distinct from general appliance repair';
  END IF;
  IF public.urbanleads_normalize_category('pharmacy') =
     public.urbanleads_normalize_category('clinic') THEN
    RAISE EXCEPTION 'Pharmacy must remain distinct from clinic services';
  END IF;
END $$;
