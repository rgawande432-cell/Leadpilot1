CREATE EXTENSION IF NOT EXISTS pgcrypto;
DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE service_role NOLOGIN BYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE SCHEMA IF NOT EXISTS auth;
CREATE OR REPLACE FUNCTION auth.uid()
RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
GRANT USAGE ON SCHEMA auth TO authenticated;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;

CREATE TABLE public.businesses (
  id uuid PRIMARY KEY,
  owner_user_id uuid NOT NULL,
  name text NOT NULL
);
CREATE TABLE public.urbanleads_buyer_requests (
  id uuid PRIMARY KEY,
  category text NOT NULL,
  requirement text NOT NULL,
  customer_location text NOT NULL,
  customer_name text NOT NULL,
  phone text,
  email text,
  dedupe_key text NOT NULL UNIQUE,
  consent_at timestamptz NOT NULL,
  consent_text text NOT NULL,
  contact_verified_at timestamptz,
  contact_verified_channel text,
  contact_verified_hash text,
  matched_business_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.urbanleads_buyer_request_attempts (
  contact_hash text NOT NULL,
  dedupe_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.urbanleads_buyer_request_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.urbanleads_buyer_requests(id) ON DELETE CASCADE,
  business_id uuid NOT NULL REFERENCES public.businesses(id),
  lead_id uuid NOT NULL UNIQUE,
  match_score integer NOT NULL
);
CREATE TABLE public.leads (
  id uuid PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES public.businesses(id),
  name text,
  phone text,
  email text,
  message text,
  source text,
  status text,
  qualification_status text,
  qualification_notes text
);
CREATE TABLE public.leadpilot_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id),
  lead_id uuid,
  notification_type text NOT NULL,
  title text NOT NULL,
  message text NOT NULL,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX leadpilot_notifications_lead_unique
  ON public.leadpilot_notifications(lead_id, notification_type)
  WHERE lead_id IS NOT NULL;
CREATE TABLE public.leadpilot_followups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id),
  lead_id uuid,
  lead_reference text NOT NULL,
  due_at timestamptz NOT NULL,
  note text,
  completed_at timestamptz
);

ALTER TABLE public.leadpilot_notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owner reads leadpilot notifications"
  ON public.leadpilot_notifications FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = leadpilot_notifications.business_id
      AND b.owner_user_id = (SELECT auth.uid())
  ));
GRANT SELECT ON public.businesses, public.leadpilot_notifications TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;

CREATE OR REPLACE FUNCTION public.notify_business_new_lead()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  INSERT INTO public.leadpilot_notifications(
    business_id, lead_id, notification_type, title, message
  ) VALUES (
    NEW.business_id, NEW.id, 'new_enquiry', 'New customer enquiry',
    left(coalesce(NEW.name, 'Customer') || ' submitted an enquiry: ' || coalesce(NEW.message, ''), 500)
  );
  RETURN NEW;
END
$function$;
CREATE TRIGGER leadpilot_new_lead_notification
AFTER INSERT ON public.leads
FOR EACH ROW EXECUTE FUNCTION public.notify_business_new_lead();

CREATE OR REPLACE FUNCTION public.submit_urbanleads_buyer_request(p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
DECLARE
  v_request_id uuid;
  v_dedupe_key text := p_payload->>'dedupe_key';
  v_contact_hash text := p_payload->>'contact_hash';
  v_recent_requests integer := 0;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(v_contact_hash));
  IF EXISTS (
    SELECT 1 FROM public.urbanleads_buyer_requests
    WHERE dedupe_key=v_dedupe_key AND consent_revoked_at IS NOT NULL
  ) THEN
    RETURN jsonb_build_object('success',false,'duplicate',true,'consent_revoked',true,
      'matched_business_count',0,'pending_match',false);
  END IF;
  SELECT count(*) INTO v_recent_requests
  FROM public.urbanleads_buyer_request_attempts
  WHERE contact_hash=v_contact_hash AND created_at>now()-interval '24 hours';
  IF v_recent_requests>=5 THEN
    RETURN jsonb_build_object('success',false,'rate_limited',true,'matched_business_count',0);
  END IF;
  INSERT INTO public.urbanleads_buyer_request_attempts(contact_hash,dedupe_key)
  VALUES(v_contact_hash,v_dedupe_key) ON CONFLICT(dedupe_key) DO NOTHING;
  IF NOT FOUND THEN
    SELECT id INTO v_request_id FROM public.urbanleads_buyer_requests WHERE dedupe_key=v_dedupe_key LIMIT 1;
    RETURN jsonb_build_object('success',true,'duplicate',true,'request_id',v_request_id,
      'matched_business_count',0,'pending_match',v_request_id IS NOT NULL);
  END IF;
  INSERT INTO public.urbanleads_buyer_requests(
    id,category,requirement,customer_location,customer_name,phone,email,dedupe_key,
    consent_at,consent_text,matched_business_count
  ) VALUES (
    gen_random_uuid(),p_payload->>'category',p_payload->>'requirement',
    p_payload->>'customer_location',p_payload->>'customer_name',
    nullif(p_payload->>'phone',''),nullif(p_payload->>'email',''),
    v_dedupe_key,coalesce((p_payload->>'consent_at')::timestamptz,now()),
    'Explicit buyer consent',0
  )
  ON CONFLICT(dedupe_key) DO UPDATE SET dedupe_key=EXCLUDED.dedupe_key
  RETURNING id INTO v_request_id;
  RETURN jsonb_build_object('success',true,'duplicate',false,'request_id',v_request_id,
    'matched_business_count',0,'pending_match',true);
END
$function$;

CREATE OR REPLACE FUNCTION public.match_pending_urbanleads_buyer_requests(p_batch_size integer DEFAULT 50)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
DECLARE v_request record; v_count integer:=0;
BEGIN
 FOR v_request IN
  SELECT r.id FROM public.urbanleads_buyer_requests r
  WHERE r.consent_at IS NOT NULL AND r.consent_text IS NOT NULL
    AND r.matched_business_count<5
  ORDER BY r.created_at,r.id
  LIMIT greatest(1,least(coalesce(p_batch_size,50),500))
  FOR UPDATE SKIP LOCKED
 LOOP
  v_count:=v_count+1;
 END LOOP;
 RETURN jsonb_build_object('eligible_requests',v_count);
END
$function$;
