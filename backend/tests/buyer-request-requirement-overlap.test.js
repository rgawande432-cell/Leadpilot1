import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const migration=readFileSync(new URL("../../supabase/migrations/20261229100000_require_buyer_requirement_overlap.sql",import.meta.url),"utf8");

test("buyer matching eligibility requires category threshold and meaningful requirement overlap",()=>{
 assert.match(migration,/CREATE OR REPLACE FUNCTION public\.urbanleads_buyer_request_match_eligible/);
 assert.match(migration,/coalesce\(p_category_hits, 0\) >= greatest\(1, coalesce\(p_min_category_hits, 1\)\)/);
 assert.match(migration,/coalesce\(p_requirement_hits, 0\) >= 1/);
});

test("direct buyer submission matching applies the shared strict eligibility gate",()=>{
 assert.match(migration,/if public\.urbanleads_buyer_request_match_eligible\(v_category_hits, v_min_category_hits, v_requirement_hits\) then/i);
});

test("scheduled pending matching applies the same strict eligibility gate",()=>{
 assert.match(migration,/IF NOT public\.urbanleads_buyer_request_match_eligible\(v_category_hits, v_min_category_hits, v_requirement_hits\) THEN CONTINUE; END IF;/i);
});

test("eligibility helper is not executable by public browser roles",()=>{
 assert.match(migration,/REVOKE EXECUTE ON FUNCTION public\.urbanleads_buyer_request_match_eligible\(integer,integer,integer\) FROM PUBLIC, anon, authenticated;/i);
 assert.match(migration,/GRANT EXECUTE ON FUNCTION public\.urbanleads_buyer_request_match_eligible\(integer,integer,integer\) TO service_role;/i);
});
