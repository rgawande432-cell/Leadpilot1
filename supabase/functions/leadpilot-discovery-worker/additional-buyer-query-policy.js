const HOSTS = ["linkedin.com/posts", "x.com", "quora.com", "bsky.app/profile"];

const PACKS = [
  {
    match: /water purifier|water filter|ro purifier|ro service|water treatment/i,
    web: ["need an RO water purifier for my home", "looking for water purifier installation", "request a water purifier service quote", "need RO filter replacement at home"],
    bluesky: ["need an RO water purifier for my home", "looking for water purifier installation", "request a water purifier service quote", "need RO filter replacement at home"],
  },
  {
    match: /cctv|security camera|surveillance|access control|security system/i,
    web: ["need CCTV cameras for my home", "looking for CCTV installation service", "request a security camera quotation", "need CCTV maintenance for my office"],
    bluesky: ["need CCTV cameras for my home", "looking for CCTV installation service", "request a security camera quotation", "need CCTV maintenance for my office"],
  },
  {
    match: /broadband|internet service|wifi|wi-fi|fiber internet/i,
    web: ["need a broadband connection at home", "looking for fiber internet in my area", "compare home Wi-Fi installation plans", "request an office internet connection quote"],
    bluesky: ["need a broadband connection at home", "looking for fiber internet in my area", "compare home Wi-Fi installation plans", "request an office internet connection quote"],
  },
  {
    match: /interior design|interior designer|modular kitchen|home interiors/i,
    web: ["looking for an interior designer for my home", "need a modular kitchen quotation", "planning home interiors and need an estimate", "looking for an interior design consultation"],
    bluesky: ["looking for an interior designer for my home", "need a modular kitchen quotation", "planning home interiors and need an estimate", "looking for an interior design consultation"],
  },
  {
    match: /appliance repair|washing machine repair|refrigerator repair|ac repair|air conditioner repair/i,
    web: ["need washing machine repair at home", "looking for refrigerator repair service", "need AC repair technician this week", "request a home appliance repair quote"],
    bluesky: ["need washing machine repair at home", "looking for refrigerator repair service", "need AC repair technician this week", "request a home appliance repair quote"],
  },
];

function areasOf(value) {
  return String(value || "India").split(/[;|]/).map((part) => part.trim()).filter(Boolean).map((part) => {
    const pieces = part.split(",").map((piece) => piece.trim()).filter(Boolean);
    const ignored = new Set(["india", "bharat", "maharashtra", "gujarat", "karnataka", "delhi", "tamil nadu", "telangana", "uttar pradesh", "rajasthan", "west bengal"]);
    return pieces.filter((piece) => !ignored.has(piece.toLowerCase())).slice(0, 2).join(" ") || pieces[0] || "India";
  });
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
        const query = (location + " " + phrase).replace(/\\s+/g, " ").trim();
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
