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
  {
    match: /pest control|termite control|fumigation/i,
    web: ["need pest control for my home","looking for termite treatment service","request pest control quotation","need cockroach control this week","घर में pest control करवाना है","ghar mein deemak ka treatment chahiye","मला pest control service पाहिजे","termite treatment quotation pahije"],
    bluesky: ["need pest control for my home","looking for termite treatment service","request pest control quotation","need cockroach control this week","घर में pest control करवाना है","ghar mein deemak ka treatment chahiye","मला pest control service पाहिजे","termite treatment quotation pahije"],
  },
  {
    match: /plumb|plumbing service/i,
    web: ["need a plumber for home repair","looking for plumbing service near me","request plumbing work quotation","need bathroom pipe leakage repair","घर में plumber चाहिए","ghar ka plumbing kaam karwana hai","मला plumber पाहिजे","plumbing quotation pahije"],
    bluesky: ["need a plumber for home repair","looking for plumbing service near me","request plumbing work quotation","need bathroom pipe leakage repair","घर में plumber चाहिए","ghar ka plumbing kaam karwana hai","मला plumber पाहिजे","plumbing quotation pahije"],
  },
  {
    match: /electrician|electrical repair|house wiring/i,
    web: ["need an electrician for home wiring","looking for electrical repair service","request electrician quotation","need inverter wiring technician","घर में electrician चाहिए","ghar ki wiring karwani hai","मला electrician पाहिजे","electrical work quotation pahije"],
    bluesky: ["need an electrician for home wiring","looking for electrical repair service","request electrician quotation","need inverter wiring technician","घर में electrician चाहिए","ghar ki wiring karwani hai","मला electrician पाहिजे","electrical work quotation pahije"],
  },
  {
    match: /packers|movers|relocation|shifting service/i,
    web: ["need packers and movers for house shifting","looking for relocation service","request home shifting quotation","need movers from my city","घर shifting के लिए packers movers चाहिए","ghar ka saman shift karwana hai","मला packers and movers पाहिजेत","shifting quotation pahije"],
    bluesky: ["need packers and movers for house shifting","looking for relocation service","request home shifting quotation","need movers from my city","घर shifting के लिए packers movers चाहिए","ghar ka saman shift karwana hai","मला packers and movers पाहिजेत","shifting quotation pahije"],
  },
  {
    match: /car repair|car mechanic|auto garage/i,
    web: ["need car repair service","looking for a trusted car mechanic","request car servicing quotation","need a garage for vehicle repair","मेरी car repair करवानी है","car mechanic chahiye","मला car repair service पाहिजे","car servicing quotation pahije"],
    bluesky: ["need car repair service","looking for a trusted car mechanic","request car servicing quotation","need a garage for vehicle repair","मेरी car repair करवानी है","car mechanic chahiye","मला car repair service पाहिजे","car servicing quotation pahije"],
  },
  {
    match: /bike repair|two wheeler|motorcycle service/i,
    web: ["need bike repair service","looking for motorcycle mechanic","request two wheeler service quote","need scooter repair at home","मुझे bike repair करवानी है","bike mechanic chahiye","मला bike repair पाहिजे","two wheeler service quotation pahije"],
    bluesky: ["need bike repair service","looking for motorcycle mechanic","request two wheeler service quote","need scooter repair at home","मुझे bike repair करवानी है","bike mechanic chahiye","मला bike repair पाहिजे","two wheeler service quotation pahije"],
  },
  {
    match: /home cleaning|deep cleaning|housekeeping/i,
    web: ["need deep cleaning for my home","looking for sofa cleaning service","request home cleaning quotation","need bathroom cleaning service","घर की deep cleaning करवानी है","sofa cleaning karwana hai","मला home cleaning पाहिजे","deep cleaning quotation pahije"],
    bluesky: ["need deep cleaning for my home","looking for sofa cleaning service","request home cleaning quotation","need bathroom cleaning service","घर की deep cleaning करवानी है","sofa cleaning karwana hai","मला home cleaning पाहिजे","deep cleaning quotation pahije"],
  },
  {
    match: /painting service|house painting|painter/i,
    web: ["need a painter for my house","looking for home painting service","request painting work estimate","need interior wall painting","घर में painting करवानी है","ghar paint karwana hai","मला painter पाहिजे","painting estimate pahije"],
    bluesky: ["need a painter for my house","looking for home painting service","request painting work estimate","need interior wall painting","घर में painting करवानी है","ghar paint karwana hai","मला painter पाहिजे","painting estimate pahije"],
  },
  {
    match: /waterproofing|terrace leakage|roof leakage/i,
    web: ["need terrace waterproofing service","looking for roof leakage repair","request waterproofing quotation","need bathroom leakage treatment","छत की waterproofing करवानी है","terrace leakage repair chahiye","मला waterproofing service पाहिजे","waterproofing estimate pahije"],
    bluesky: ["need terrace waterproofing service","looking for roof leakage repair","request waterproofing quotation","need bathroom leakage treatment","छत की waterproofing करवानी है","terrace leakage repair chahiye","मला waterproofing service पाहिजे","waterproofing estimate pahije"],
  },
  {
    match: /solar installation|solar panel|rooftop solar/i,
    web: ["need rooftop solar installation","looking for solar panel installer","request solar system quotation","need solar for my home","घर पर solar लगवाना है","solar panel ka quotation chahiye","मला rooftop solar पाहिजे","solar installation estimate pahije"],
    bluesky: ["need rooftop solar installation","looking for solar panel installer","request solar system quotation","need solar for my home","घर पर solar लगवाना है","solar panel ka quotation chahiye","मला rooftop solar पाहिजे","solar installation estimate pahije"],
  },
  {
    match: /event planner|event management|birthday party/i,
    web: ["need an event planner for my function","looking for birthday party organiser","request event management quotation","need a decorator for family event","मुझे event planner चाहिए","birthday party organise karni hai","मला event planner पाहिजे","event decoration quotation pahije"],
    bluesky: ["need an event planner for my function","looking for birthday party organiser","request event management quotation","need a decorator for family event","मुझे event planner चाहिए","birthday party organise karni hai","मला event planner पाहिजे","event decoration quotation pahije"],
  },
  {
    match: /wedding photographer|photography service|videographer/i,
    web: ["looking for a wedding photographer","need a photographer for my event","request photography package quotation","need a videographer for function","शादी के लिए photographer चाहिए","wedding photographer ka rate chahiye","मला wedding photographer पाहिजे","photography package quotation pahije"],
    bluesky: ["looking for a wedding photographer","need a photographer for my event","request photography package quotation","need a videographer for function","शादी के लिए photographer चाहिए","wedding photographer ka rate chahiye","मला wedding photographer पाहिजे","photography package quotation pahije"],
  },
  {
    match: /bakery|custom cake|cake shop/i,
    web: ["need a bakery for a custom cake","looking to order a birthday cake","request cake price quotation","need a wedding cake designer","birthday cake order karna hai","custom cake chahiye","मला custom cake पाहिजे","cake order quotation pahije"],
    bluesky: ["need a bakery for a custom cake","looking to order a birthday cake","request cake price quotation","need a wedding cake designer","birthday cake order karna hai","custom cake chahiye","मला custom cake पाहिजे","cake order quotation pahije"],
  },
  {
    match: /pet grooming|veterinary|vet clinic|pet care/i,
    web: ["looking for a vet clinic for my pet","need pet grooming service","request veterinary consultation","need a dog grooming appointment","मेरे pet के लिए vet चाहिए","pet grooming karwana hai","मला vet clinic पाहिजे","pet grooming appointment pahije"],
    bluesky: ["looking for a vet clinic for my pet","need pet grooming service","request veterinary consultation","need a dog grooming appointment","मेरे pet के लिए vet चाहिए","pet grooming karwana hai","मला vet clinic पाहिजे","pet grooming appointment pahije"],
  },
  {
    match: /dental clinic|dentist|dental care/i,
    web: ["looking for a dentist near me","need a dental clinic appointment","request dental treatment estimate","need teeth cleaning service","मुझे dentist चाहिए","dental clinic appointment chahiye","मला dentist पाहिजे","dental treatment estimate pahije"],
    bluesky: ["looking for a dentist near me","need a dental clinic appointment","request dental treatment estimate","need teeth cleaning service","मुझे dentist चाहिए","dental clinic appointment chahiye","मला dentist पाहिजे","dental treatment estimate pahije"],
  },
  {
    match: /physiotherapy|physiotherapist|rehabilitation/i,
    web: ["looking for a physiotherapist","need physiotherapy sessions at home","request physiotherapy consultation","need sports injury rehabilitation","मुझे physiotherapist चाहिए","physiotherapy ghar par chahiye","मला physiotherapist पाहिजे","physiotherapy consultation pahije"],
    bluesky: ["looking for a physiotherapist","need physiotherapy sessions at home","request physiotherapy consultation","need sports injury rehabilitation","मुझे physiotherapist चाहिए","physiotherapy ghar par chahiye","मला physiotherapist पाहिजे","physiotherapy consultation pahije"],
  },
  {
    match: /legal services|lawyer|advocate/i,
    web: ["looking for a lawyer for property matter","need legal consultation","request advocate consultation fee","need a lawyer for documentation","मुझे property lawyer चाहिए","legal advice ke liye lawyer chahiye","मला advocate पाहिजे","lawyer consultation fees pahije"],
    bluesky: ["looking for a lawyer for property matter","need legal consultation","request advocate consultation fee","need a lawyer for documentation","मुझे property lawyer चाहिए","legal advice ke liye lawyer chahiye","मला advocate पाहिजे","lawyer consultation fees pahije"],
  },
  {
    match: /accounting service|chartered accountant|tax consultant|gst consultant/i,
    web: ["looking for a chartered accountant","need GST filing service","request tax consultant quotation","need accounting services for my business","मुझे GST consultant चाहिए","CA for tax filing chahiye","मला CA पाहिजे","GST filing quotation pahije"],
    bluesky: ["looking for a chartered accountant","need GST filing service","request tax consultant quotation","need accounting services for my business","मुझे GST consultant चाहिए","CA for tax filing chahiye","मला CA पाहिजे","GST filing quotation pahije"],
  },
  {
    match: /laundry|dry cleaning|garment cleaning/i,
    web: ["need laundry pickup service","looking for dry cleaning near me","request laundry service price","need suit dry cleaning","कपड़े dry clean करवाने हैं","laundry pickup chahiye","मला laundry service पाहिजे","dry cleaning rate pahije"],
    bluesky: ["need laundry pickup service","looking for dry cleaning near me","request laundry service price","need suit dry cleaning","कपड़े dry clean करवाने हैं","laundry pickup chahiye","मला laundry service पाहिजे","dry cleaning rate pahije"],
  },
  {
    match: /travel agency|tour operator|holiday package/i,
    web: ["looking for a travel agency for family trip","need a holiday package quotation","request tour operator details","planning a trip and need travel agent","family tour package chahiye","travel agent se quotation chahiye","मला travel agency पाहिजे","holiday package quotation pahije"],
    bluesky: ["looking for a travel agency for family trip","need a holiday package quotation","request tour operator details","planning a trip and need travel agent","family tour package chahiye","travel agent se quotation chahiye","मला travel agency पाहिजे","holiday package quotation pahije"],
  },
  {
    match: /security guard|security agency|security services/i,
    web: ["need security guards for my building","looking for a security agency","request security services quotation","need guards for office premises","building ke liye security guard chahiye","security agency ka quotation chahiye","मला security guards पाहिजेत","security service quotation pahije"],
    bluesky: ["need security guards for my building","looking for a security agency","request security services quotation","need guards for office premises","building ke liye security guard chahiye","security agency ka quotation chahiye","मला security guards पाहिजेत","security service quotation pahije"],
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
