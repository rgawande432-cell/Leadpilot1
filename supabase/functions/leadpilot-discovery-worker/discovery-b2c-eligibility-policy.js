const B2B_ONLY_CATEGORY_PATTERNS = [
  { pattern: /digital marketing|marketing agency|social media marketing|seo agency|lead generation agency|advertising agency/i, category: "digital_marketing_agency" },
  { pattern: /wholesale|manufacturer|manufacturing|industrial supplier|raw material supplier|bulk supplier|distributor|vendor sourcing|b2b procurement/i, category: "b2b_procurement" },
];

/**
 * Public-post discovery is a B2C buyer-intent engine. Categories that only
 * sell services to other businesses must not create consumer search jobs.
 */
export function evaluateB2CDiscoveryEligibility({ business = {}, category = "" } = {}) {
  const values = [
    category,
    business.business_type,
    business.niche,
    ...(Array.isArray(business.services) ? business.services : []),
  ].filter(Boolean).map((value) => String(value).trim());

  const matched = B2B_ONLY_CATEGORY_PATTERNS.find(({ pattern }) =>
    values.some((value) => pattern.test(value))
  );

  if (matched) {
    return {
      eligible: false,
      reason: "b2b_service_category",
      category: matched.category,
    };
  }

  return { eligible: true, reason: null, category: null };
}
