\set ON_ERROR_STOP on
do $$
declare
  hindi text[];
  mixed text[];
  marathi text[];
begin
  hindi := public.urbanleads_buyer_request_terms('मुझे AC चाहिए', 2, 18);
  if not ('मुझे' = any(hindi)) or not ('चाहिए' = any(hindi)) or not ('AC' = any(hindi)) then
    raise exception 'Hindi tokenizer lost Devanagari or Latin terms: %', hindi;
  end if;
  mixed := public.urbanleads_buyer_request_terms('मुझे modular-kitchen चाहिए', 2, 18);
  if not ('मुझे' = any(mixed)) or not ('modular' = any(mixed)) or not ('kitchen' = any(mixed)) then
    raise exception 'Mixed-script tokenizer failed: %', mixed;
  end if;
  marathi := public.urbanleads_buyer_request_terms('मला पुण्यात घर बांधायचे आहे', 2, 18);
  if not ('मला' = any(marathi)) or not ('पुण्यात' = any(marathi)) or not ('घर' = any(marathi)) then
    raise exception 'Marathi tokenizer failed: %', marathi;
  end if;
  if not public.urbanleads_location_matches('पुणे, महाराष्ट्र', 'पुणे, महाराष्ट्र') then
    raise exception 'Unicode locality comparison failed for identical Marathi locations';
  end if;
  if public.urbanleads_location_matches('पुणे, महाराष्ट्र', 'नाशिक, महाराष्ट्र') then
    raise exception 'Unicode locality comparison incorrectly matched different cities';
  end if;
end $$;
