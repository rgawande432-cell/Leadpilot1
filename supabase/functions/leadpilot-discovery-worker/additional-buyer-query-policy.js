import { normalizeSearchArea } from "./query-builder.js";

const HOSTS = ["linkedin.com/posts", "x.com inurl:status", "quora.com", "bsky.app/profile inurl:post"];

const PACKS = [
  {
    match: /water purifier|water filter|ro purifier|ro service|water treatment/i,
    web: ["need an RO water purifier for my home", "looking for water purifier installation", "request a water purifier service quote", "need RO filter replacement at home", "मुझे घर के लिए RO purifier चाहिए", "ghar ke liye RO chahiye", "मला RO water purifier पाहिजे", "RO installation ka quotation chahiye"],
    bluesky: ["need an RO water purifier for my home", "looking for water purifier installation", "request a water purifier service quote", "need RO filter replacement at home", "मुझे घर के लिए RO purifier चाहिए", "ghar ke liye RO chahiye", "मला RO water purifier पाहिजे", "RO installation ka quotation chahiye"],
  },
  {
    match: /cctv|security camera|surveillance|access control|security system/i,
    web: ["need CCTV cameras for my home", "looking for CCTV installation service", "request a security camera quotation", "need CCTV maintenance for my office", "घर के लिए CCTV लगवाना है", "CCTV installation ka rate chahiye", "मला CCTV camera बसवायचे आहेत", "office CCTV quotation pahije"],
    bluesky: ["need CCTV cameras for my home", "looking for CCTV installation service", "request a security camera quotation", "need CCTV maintenance for my office", "घर के लिए CCTV लगवाना है", "CCTV installation ka rate chahiye", "मला CCTV camera बसवायचे आहेत", "office CCTV quotation pahije"],
  },
  {
    match: /broadband|internet service|wifi|wi-fi|fiber internet/i,
    web: ["need a broadband connection at home", "looking for fiber internet in my area", "compare home Wi-Fi installation plans", "request an office internet connection quote", "घर पर broadband connection चाहिए", "mere area mein fiber internet chahiye", "मला नवीन broadband connection पाहिजे", "office internet connection quotation pahije"],
    bluesky: ["need a broadband connection at home", "looking for fiber internet in my area", "compare home Wi-Fi installation plans", "request an office internet connection quote", "घर पर broadband connection चाहिए", "mere area mein fiber internet chahiye", "मला नवीन broadband connection पाहिजे", "office internet connection quotation pahije"],
  },
  {
    match: /interior design|interior designer|modular kitchen|home interiors/i,
    web: ["looking for an interior designer for my home", "need a modular kitchen quotation", "planning home interiors and need an estimate", "looking for an interior design consultation", "मुझे घर का interior करवाना है", "modular kitchen ka estimate chahiye", "मला घराचे interior design करून पाहिजे", "home interior quotation pahije"],
    bluesky: ["looking for an interior designer for my home", "need a modular kitchen quotation", "planning home interiors and need an estimate", "looking for an interior design consultation", "मुझे घर का interior करवाना है", "modular kitchen ka estimate chahiye", "मला घराचे interior design करून पाहिजे", "home interior quotation pahije"],
  },
  {
    match: /appliance repair|washing machine repair|refrigerator repair|ac repair|air conditioner repair/i,
    web: ["need washing machine repair at home", "looking for refrigerator repair service", "need AC repair technician this week", "request a home appliance repair quote", "घर पर washing machine repair करवाना है", "fridge repair karwana hai", "मला AC repair service पाहिजे", "washing machine repair quotation pahije"],
    bluesky: ["need washing machine repair at home", "looking for refrigerator repair service", "need AC repair technician this week", "request a home appliance repair quote", "घर पर washing machine repair करवाना है", "fridge repair karwana hai", "मला AC repair service पाहिजे", "washing machine repair quotation pahije"],
  },
];

function areasOf(value) {
  return [...new Set(
    String(value || "India")
      .split(/[;|]/)
      .map((part) => normalizeSearchArea(part))
      .filter(Boolean),
  )];
}

/** Add high-intent service request phrases only for matching categories and approved public-post hosts. */
export function buildAdditionalBuyerQueries(category, area, platform = "web") {
  const pack = PACKS.find((entry) => entry.match.test(String(category || "")));
  if (!pack) return [];
  const phrases = platform === "bluesky" ? pack.bluesky : pack.web;
  const locations = [...new Set(areasOf(area))];
  const queries = [];
  for (const location of locations) {
    for (const phrase of phrases) {
      if (platform === "bluesky") {
        const query = (location + " " + phrase).replace(/\s+/g, " ").trim();
        if (query.length <= 180) queries.push(query);
      } else {
        for (const host of HOSTS) {
          const query = '"' + location.replace(/"/g, "") + '" ' + phrase + " site:" + host + " -jobs -careers -vacancies -recruitment -testimonial -completed -portfolio -project-update -inauguration";
          if (query.length <= 220) queries.push(query);
        }
      }
    }
  }
  return [...new Set(queries)];
}
