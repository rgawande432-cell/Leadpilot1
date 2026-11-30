# Owner Setup: Tavily Web Search for UrbanLeads

The worker integration is already deployed (Supabase discovery-worker v51). The source catalog is enabled and terms-reviewed, but searches remain gated until the owner adds the key securely.

## Connect the free Researcher tier
1. Sign up/sign in at https://app.tavily.com/ and review/accept current provider terms.
2. Create an API key from the account dashboard. Current official pricing lists 1,000 credits/month for the free Researcher tier, no card. Basic Search is 1 credit; confirm current pricing/limits in the account dashboard.
3. In Supabase Dashboard → Project → Edge Functions → Secrets (or project secrets UI), add:
   - Name: `TAVILY_API_KEY`
   - Value: your private Tavily key
4. Never paste this key into ChatGPT, GitHub, website frontend, or public files.
5. Allow the existing scheduled discovery worker to run. Confirm provider health shows connected/healthy and inspect scan reports.
6. Keep Tavily pay-as-you-go disabled unless you deliberately approve paid usage. Free plan requests stop when credits are exhausted, according to Tavily.
7. Review and manually verify any discovered public signal before treating it as an enquiry or contacting anyone.

## Data handling
- Results are public research signals and are not confirmed buyers.
- The worker stores evidence/URLs per business; it does not auto-contact people.
- Do not cross-share cached results across businesses without Tavily confirmation.
- Respect underlying publishers' rights and applicable laws.

Official references:
- Commercial/customer-facing app use: https://help.tavily.com/articles/5880393096-permitted-use-customer-applications
- Pricing/free plan: https://www.tavily.com/pricing
- Output storage rules: https://help.tavily.com/articles/1612400809-storing-caching-retaining-output
