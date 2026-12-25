import { summarizeSourceDates } from "./source-date-diagnostics.js";

Deno.test("source date diagnostics keep missing, invalid, future, stale, and fresh distinct", () => {
  const now = Date.parse("2026-12-12T12:00:00.000Z");
  const summary = summarizeSourceDates([
    { provider: "searxng", date: "" },
    { provider: "searxng", date: "not-a-date" },
    { provider: "bluesky", date: "2026-12-13T12:00:00.000Z" },
    { provider: "bluesky", date: "2026-10-01T12:00:00.000Z" },
    { provider: "quora", date: "2026-12-10T12:00:00.000Z" },
  ], now, 21 * 86400000);
  if (summary.total !== 5 || summary.missing !== 1 || summary.invalid !== 1 ||
      summary.future !== 1 || summary.stale !== 1 || summary.fresh !== 1) {
    throw new Error("Date buckets were not kept distinct: " + JSON.stringify(summary));
  }
  if (summary.by_provider.searxng.missing !== 1 || summary.by_provider.searxng.invalid !== 1) {
    throw new Error("Provider-specific date diagnostics are incorrect");
  }
});

Deno.test("source date diagnostics never treat crawl time as publication time", () => {
  const summary = summarizeSourceDates([{ provider: "searxng", date: null }], Date.now());
  if (summary.missing !== 1 || summary.fresh !== 0) {
    throw new Error("Missing publication date must not be silently marked fresh");
  }
});

Deno.test("source date diagnostics use alternate provider publication fields",()=>{const now=Date.parse("2026-12-12T12:00:00Z");const s=summarizeSourceDates([{provider:"tavily",published_at:"2026-12-11T10:00:00Z"},{provider:"bluesky",publishedDate:"2026-12-10T10:00:00Z"}],now);if(s.fresh!==2||s.missing!==0||s.invalid!==0)throw Error("alternate date fields not normalized");});
Deno.test("source date diagnostics skip invalid preferred field for valid alternate date",()=>{const now=Date.parse("2026-12-12T12:00:00Z");const s=summarizeSourceDates([{provider:"tavily",date:"bad",published_at:"2026-12-11T10:00:00Z"}],now);if(s.fresh!==1||s.invalid!==0)throw Error("valid alternate date ignored");});
Deno.test("source date diagnostics mark invalid only when all supplied date fields are invalid",()=>{const s=summarizeSourceDates([{provider:"x",date:"bad",published_at:0,publishedDate:{value:"2026-12-11"}}],Date.now());if(s.invalid!==1||s.missing!==0)throw Error("invalid fallback classification wrong");});
Deno.test("source date diagnostics matrix covers 100 provider/date-field combinations",()=>{const now=Date.parse("2026-12-12T12:00:00Z");const providers=["searxng","bluesky","tavily","unknown","provider5"];const fields=["date","published_at","publishedDate"];const values=["2026-12-11","2026-10-01","2026-12-13","bad",""];const rows=[];for(let i=0;i<100;i++){const row={provider:providers[i%providers.length]};row[fields[Math.floor(i/5)%3]]=values[i%5];rows.push(row);}const s=summarizeSourceDates(rows,now,21*86400000);if(s.total!==100||s.fresh+s.stale+s.future+s.invalid+s.missing!==100)throw Error("100-case date bucket matrix does not balance");for(const p of providers){const b=s.by_provider[p];if(!b||b.total!==20||b.fresh+b.stale+b.future+b.invalid+b.missing!==20)throw Error("provider bucket totals mismatch: "+p);}});

Deno.test("source date diagnostics recognize camelCase publishedAt from public API adapters",()=>{const now=Date.parse("2026-12-12T12:00:00Z");const s=summarizeSourceDates([{provider:"bluesky",publishedAt:"2026-12-11T10:00:00Z"},{provider:"bluesky",publishedAt:"2026-12-13T10:00:00Z"}],now);if(s.fresh!==1||s.future!==1||s.missing!==0||s.invalid!==0)throw Error("publishedAt date buckets incorrect");});
