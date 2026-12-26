# UrbanLeads / UrbanBuying SEO keyword-intent and internal-link map
Updated: 26 December 2026
Scope: public website pages only. Private workspaces stay `noindex,follow` and are excluded from the XML sitemap.
Method: qualitative intent mapping from the existing page set and product scope. This is not a paid keyword-volume report; search volume, difficulty and rankings are not asserted.

## Cluster A — AI lead generation and organic customer acquisition
| URL | Primary query theme | Intent | Supporting themes |
|---|---|---|---|
| `/ai-lead-generation.html` | AI lead generation for small businesses | Informational / commercial investigation | AI lead generation tools, qualified enquiries, lead qualification |
| `/organic-leads-small-business.html` | organic leads for small businesses | Informational | get business leads organically, customer acquisition without ads |
| `/organic-lead-generation-india.html` | organic lead generation in India | Informational / commercial investigation | local business leads India, sustainable customer acquisition |
| `/organic-lead-generation-for-retailers.html` | organic lead generation for retailers | Informational | retail customer enquiries, local retail marketing |
| `/get-customers-without-paid-ads.html` | get customers without paid ads | Informational | organic marketing, local discovery, referrals and content |
| `/lead-management-for-small-business.html` | lead management for small businesses | Commercial investigation | enquiry tracking, follow-up workflow, CRM basics |

## Cluster B — Local SEO and local business marketing
| URL | Primary query theme | Intent | Supporting themes |
|---|---|---|---|
| `/local-seo-small-business-india.html` | local SEO for small businesses in India | Informational / commercial investigation | Google Business Profile, local intent, location pages |
| `/local-business-marketing.html` | local business marketing in India | Informational | marketing for nearby customers, local visibility |
| `/ai-marketing-for-local-business.html` | AI marketing for local businesses | Informational / commercial investigation | AI-assisted content, enquiry workflows |
| `/ai-business-growth-for-local-business.html` | AI business growth for local businesses | Informational | practical AI workflows, customer acquisition |
| `/marketing-tools-small-business-india.html` | marketing tools for small businesses in India | Commercial investigation | free marketing tools, SEO and CRM tools |

## Cluster C — Industry-specific local marketing
| URL | Primary query theme | Intent |
|---|---|---|
| `/marketing-for-clothing-stores.html` | marketing for clothing stores and boutiques | Informational / commercial investigation |
| `/marketing-for-electronics-stores.html` | marketing for electronics and mobile shops | Informational / commercial investigation |
| `/marketing-for-furniture-stores.html` | marketing for furniture stores | Informational / commercial investigation |
| `/marketing-for-jewellery-stores.html` | marketing for jewellery stores | Informational / commercial investigation |
| `/marketing-for-restaurants-and-cafes.html` | marketing for restaurants and cafes | Informational / commercial investigation |
| `/marketing-for-home-services.html` | marketing for home-service businesses | Informational / commercial investigation |

## Cluster D — AI Dukaan Manager product discovery
| URL | Primary query theme | Intent | Supporting themes |
|---|---|---|---|
| `/ai-dukaan-manager-for-shops.html` | AI inventory and shop management software for Indian retailers | Commercial investigation | shop inventory software, purchase and sales management, supplier PO, expiry lots, FEFO, receivables |

The signed-in workspace `/ai-dukaan-manager.html` and `/daily-collection-forecast.html` are private application surfaces, not acquisition landing pages. Keep them `noindex,follow` and out of the sitemap.

## Core conversion and navigation pages
- `/`: brand and product discovery hub; link to lead-generation, local SEO, retailer and AI Dukaan landing pages.
- `/buyer-request.html`: customer-intent conversion page; link only from relevant buyer-intent content.
- `/business-directory.html`: business discovery page; avoid presenting it as proof of buyer intent or lead quality.

## Internal-link architecture
1. The homepage links to the AI lead-generation hub, local SEO guide, retailer acquisition guide and AI Dukaan product landing page.
2. The AI lead-generation hub links to organic-lead and lead-management guides; these pages link back to the hub.
3. The local-business-marketing hub links to local SEO and industry-specific pages; vertical pages link back to the hub and local SEO.
4. Retail acquisition pages link contextually to the AI Dukaan product landing page for shop operations, not to the private workspace.
5. The AI Dukaan product landing page links to relevant local-business marketing and local SEO education. The private workspace remains noindex.
6. Use descriptive anchor text that explains the destination; avoid repeated exact-match keyword stuffing.

## Release validation
- Every public HTML page: unique title, useful meta description, one visible H1, canonical URL, correct language.
- Every indexable canonical URL appears exactly once in sitemap; noindex URLs do not appear.
- Canonicals and sitemap use `https://urbanbuying.com`.
- Check internal links for HTTP errors and redirect chains, then validate mobile Core Web Vitals and search indexing after preview/production approval.
- Do not promise Google rankings, traffic or lead volume. Measure impressions, qualified organic sessions and consented buyer enquiries over time.
