-- Preserve explicit-consent buyer enquiries when no opted-in business matches.
-- Keep the production function body intact and replace only the former delete-on-no-match branch.
DO $patch$
DECLARE
  v_definition text;
  v_old text;
  v_new text;
BEGIN
  SELECT pg_get_functiondef('public.submit_urbanleads_buyer_request(jsonb)'::regprocedure)
  INTO v_definition;

  v_old := E'if v_count = 0 then\n    delete from public.urbanleads_buyer_requests where id = v_request_id;\n    return jsonb_build_object(\'success\', true, \'duplicate\', false, \'request_id\', null, \'matched_business_count\', 0);\n  end if;';
  v_new := E'if v_count = 0 then\n    update public.urbanleads_buyer_requests set matched_business_count = 0 where id = v_request_id;\n    return jsonb_build_object(\'success\', true, \'duplicate\', false, \'request_id\', v_request_id, \'matched_business_count\', 0, \'pending_match\', true);\n  end if;';

  IF position(v_old IN v_definition) = 0 THEN
    IF position('pending_match' IN v_definition) > 0
       AND position('delete from public.urbanleads_buyer_requests' IN lower(v_definition)) = 0 THEN
      RETURN;
    END IF;
    RAISE EXCEPTION 'Expected buyer-request no-match branch not found; refusing to patch';
  END IF;

  v_definition := replace(v_definition, v_old, v_new);
  EXECUTE v_definition;
END
$patch$;

-- These three SECURITY DEFINER functions already enforce auth.uid() ownership
-- inside their bodies. Remove inherited PUBLIC/anonymous execution while
-- retaining the intended signed-in owner workflows.
REVOKE EXECUTE ON FUNCTION public.leadpilot_engine_health(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.mark_public_prospect_contact_verified(uuid,text,text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.save_verified_intent_as_prospect(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.leadpilot_engine_health(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mark_public_prospect_contact_verified(uuid,text,text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_verified_intent_as_prospect(uuid) TO authenticated, service_role;
