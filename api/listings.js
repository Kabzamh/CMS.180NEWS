// src/lib/feed/parse.ts
var NAMED = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  rsquo: "\u2019",
  lsquo: "\u2018",
  rdquo: "\u201D",
  ldquo: "\u201C",
  sbquo: "\u201A",
  bdquo: "\u201E",
  ndash: "\u2013",
  mdash: "\u2014",
  hellip: "\u2026",
  bull: "\u2022",
  middot: "\xB7",
  copy: "\xA9",
  reg: "\xAE",
  trade: "\u2122",
  deg: "\xB0",
  times: "\xD7",
  frac12: "\xBD",
  frac14: "\xBC",
  pound: "\xA3",
  euro: "\u20AC",
  cent: "\xA2",
  yen: "\xA5",
  laquo: "\xAB",
  raquo: "\xBB",
  shy: "",
  zwnj: "",
  zwj: "",
  ensp: " ",
  emsp: " ",
  thinsp: " ",
  eacute: "\xE9",
  egrave: "\xE8",
  ecirc: "\xEA",
  euml: "\xEB",
  aacute: "\xE1",
  agrave: "\xE0",
  acirc: "\xE2",
  auml: "\xE4",
  aring: "\xE5",
  atilde: "\xE3",
  ccedil: "\xE7",
  iacute: "\xED",
  icirc: "\xEE",
  iuml: "\xEF",
  ntilde: "\xF1",
  oacute: "\xF3",
  ocirc: "\xF4",
  ouml: "\xF6",
  oslash: "\xF8",
  otilde: "\xF5",
  uacute: "\xFA",
  ucirc: "\xFB",
  uuml: "\xFC",
  szlig: "\xDF",
  Eacute: "\xC9",
  Aacute: "\xC1",
  Ouml: "\xD6",
  Uuml: "\xDC",
  Ccedil: "\xC7"
};
function decodeEntities(input) {
  return input.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]+);/gi, (match, entity) => {
    if (entity[0] === "#") {
      const hex = entity[1] === "x" || entity[1] === "X";
      const code = parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
      if (!Number.isFinite(code) || code <= 0 || code > 1114111) return match;
      try {
        return String.fromCodePoint(code);
      } catch {
        return match;
      }
    }
    return NAMED[entity] ?? NAMED[entity.toLowerCase()] ?? match;
  });
}
function htmlToText(html) {
  const stripped = html.replace(/<(script|style|figcaption|iframe)\b[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/<br\s*\/?>|<\/(p|div|li|h[1-6])>/gi, " ").replace(/<\/?[a-zA-Z][^>]*>/g, "");
  return decodeEntities(stripped).replace(/[\u00a0\s]+/g, " ").trim();
}
function safeUrl(input) {
  if (!input) return void 0;
  let u = input.trim();
  if (u.startsWith("//")) u = `https:${u}`;
  if (/^http:\/\//i.test(u)) u = `https://${u.slice(7)}`;
  if (!/^https:\/\//i.test(u)) return void 0;
  try {
    return new URL(u).href;
  } catch {
    return void 0;
  }
}
function hashId(input) {
  let h1 = 3735928559;
  let h2 = 1103547991;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ h1 >>> 16, 2246822507) ^ Math.imul(h2 ^ h2 >>> 13, 3266489909);
  h2 = Math.imul(h2 ^ h2 >>> 16, 2246822507) ^ Math.imul(h1 ^ h1 >>> 13, 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
var MAX_AGE_MS = 21 * 24 * 60 * 60 * 1e3;

// src/lib/feed/sources.ts
var SECTIONS = [
  { id: "elections", label: "Elections" },
  { id: "south-africa", label: "South Africa" },
  { id: "politics", label: "Politics" },
  { id: "business", label: "Business" },
  { id: "sport", label: "Sport" },
  { id: "world", label: "World" },
  { id: "africa", label: "Africa" },
  { id: "tech", label: "Tech" },
  { id: "life", label: "Life" },
  { id: "opinion", label: "Opinions" },
  // Listings, not news: posted by the team or drawn from the sources in LISTING_SOURCES.
  { id: "vacancies", label: "Vacancies" },
  { id: "gigs", label: "Gig guide" }
];
var SECTION_BY_ID = Object.fromEntries(
  SECTIONS.map((s) => [s.id, s])
);
var DM_DATE_FIX = -2 * 60 * 60 * 1e3;
var dm = { sourceId: "dm", dateFixMs: DM_DATE_FIX };
var iol = { sourceId: "iol", ttlSeconds: 300 };
var sabc = { sourceId: "sabc", noImages: true };
var FEEDS = [
  // Elections
  { id: "citizen-elections", sourceId: "citizen", section: "elections", url: "https://www.citizen.co.za/news/south-africa/elections/feed/" },
  { id: "sabc-elections", ...sabc, section: "elections", url: "https://www.sabcnews.com/sabcnews/tag/elections/feed/" },
  // South Africa
  { id: "iol-sa", ...iol, section: "south-africa", url: "https://iol.co.za/rss/iol/news/south-africa/" },
  { id: "dm-main", ...dm, section: "south-africa", url: "https://www.dailymaverick.co.za/dmrss/" },
  { id: "citizen-sa", sourceId: "citizen", section: "south-africa", url: "https://www.citizen.co.za/news/south-africa/feed/" },
  { id: "sabc-sa", ...sabc, section: "south-africa", url: "https://www.sabcnews.com/sabcnews/category/south-africa/feed/" },
  { id: "groundup", sourceId: "groundup", section: "south-africa", url: "https://groundup.org.za/sitenews/rss/" },
  // The government news agency. Its one feed carries all of its reports, and they are filed under South Africa.
  { id: "sanews", sourceId: "sanews", section: "south-africa", noAuthors: true, ttlSeconds: 300, url: "https://www.sanews.gov.za/rss.xml" },
  // Politics
  { id: "dm-politics", ...dm, section: "politics", url: "https://www.dailymaverick.co.za/dmrss/?section=politics" },
  { id: "citizen-politics", sourceId: "citizen", section: "politics", url: "https://www.citizen.co.za/news/south-africa/politics/feed/" },
  { id: "sabc-politics", ...sabc, section: "politics", url: "https://www.sabcnews.com/sabcnews/category/politics/feed/" },
  // Business
  { id: "iol-business", ...iol, section: "business", url: "https://iol.co.za/rss/iol/business/" },
  { id: "moneyweb", sourceId: "moneyweb", section: "business", url: "https://www.moneyweb.co.za/feed/" },
  { id: "dm-business", ...dm, section: "business", url: "https://www.dailymaverick.co.za/dmrss/?section=business-maverick" },
  { id: "citizen-business", sourceId: "citizen", section: "business", url: "https://www.citizen.co.za/business/feed/" },
  // Sport
  { id: "iol-sport", ...iol, section: "sport", url: "https://iol.co.za/rss/iol/sport/" },
  { id: "citizen-sport", sourceId: "citizen", section: "sport", url: "https://www.citizen.co.za/sport/feed/" },
  { id: "dm-sport", ...dm, section: "sport", url: "https://www.dailymaverick.co.za/dmrss/?section=sport" },
  { id: "sarugby", sourceId: "sarugby", section: "sport", url: "https://www.sarugbymag.co.za/feed/" },
  // World
  { id: "bbc-world", sourceId: "bbc", section: "world", url: "https://feeds.bbci.co.uk/news/world/rss.xml" },
  { id: "dm-world", ...dm, section: "world", url: "https://www.dailymaverick.co.za/dmrss/?section=world" },
  { id: "aljazeera", sourceId: "aljazeera", section: "world", url: "https://www.aljazeera.com/xml/rss/all.xml" },
  // Africa
  { id: "bbc-africa", sourceId: "bbc", section: "africa", url: "https://feeds.bbci.co.uk/news/world/africa/rss.xml" },
  { id: "africanews", sourceId: "africanews", section: "africa", url: "https://www.africanews.com/feed/rss" },
  // Tech
  { id: "techcentral", sourceId: "techcentral", section: "tech", ttlSeconds: 300, url: "https://techcentral.co.za/feed/" },
  { id: "itweb", sourceId: "itweb", section: "tech", ttlSeconds: 300, url: "https://www.itweb.co.za/rss" },
  // Life
  { id: "iol-lifestyle", ...iol, section: "life", ttlSeconds: 600, url: "https://iol.co.za/rss/iol/lifestyle/" },
  { id: "iol-entertainment", ...iol, section: "life", ttlSeconds: 600, url: "https://iol.co.za/rss/iol/entertainment/" },
  { id: "dm-life", ...dm, section: "life", ttlSeconds: 600, url: "https://www.dailymaverick.co.za/dmrss/?section=maverick-life" },
  { id: "citizen-lifestyle", sourceId: "citizen", section: "life", ttlSeconds: 600, url: "https://www.citizen.co.za/lifestyle/feed/" },
  // Opinions
  { id: "dm-opinion", ...dm, section: "opinion", ttlSeconds: 900, url: "https://www.dailymaverick.co.za/dmrss/?section=opinionistas" },
  { id: "citizen-opinion", sourceId: "citizen", section: "opinion", ttlSeconds: 900, url: "https://www.citizen.co.za/news/opinion/feed/" },
  { id: "iol-opinion", ...iol, section: "opinion", ttlSeconds: 900, url: "https://iol.co.za/rss/iol/opinion/" }
];
var FEED_BY_ID = Object.fromEntries(FEEDS.map((f) => [f.id, f]));
var LISTING_SOURCES = [
  {
    id: "govposts",
    kind: "vacancies",
    name: "GovPosts",
    home: "https://govposts.co.za/",
    // GovPosts asks for this line to be shown with its data, linked to its site.
    credit: "Data: govposts.co.za, from DPSA Public Service Vacancy Circulars"
  },
  { id: "dpsa", kind: "vacancies", name: "DPSA vacancy circular", home: "https://www.dpsa.gov.za/newsroom/psvc/" },
  { id: "smartrecruiters", kind: "vacancies", name: "SmartRecruiters", home: "https://jobs.smartrecruiters.com/" },
  { id: "greenhouse", kind: "vacancies", name: "Greenhouse", home: "https://www.greenhouse.com/" },
  { id: "jobicy", kind: "vacancies", name: "Jobicy", home: "https://jobicy.com/" },
  { id: "adzuna", kind: "vacancies", name: "Adzuna South Africa", home: "https://www.adzuna.co.za/", needsKey: true },
  { id: "artscape", kind: "gigs", name: "Artscape Theatre Centre", home: "https://www.artscape.co.za/" },
  { id: "statetheatre", kind: "gigs", name: "South African State Theatre", home: "https://www.statetheatre.co.za/" },
  { id: "stellenbosch", kind: "gigs", name: "Visit Stellenbosch", home: "https://www.visitstellenbosch.org/" },
  { id: "ticketmaster", kind: "gigs", name: "Ticketmaster South Africa", home: "https://www.ticketmaster.co.za/", needsKey: true },
  { id: "quicket", kind: "gigs", name: "Quicket", home: "https://www.quicket.co.za/", needsKey: true }
];
var LISTING_SOURCE_BY_ID = Object.fromEntries(LISTING_SOURCES.map((s) => [s.id, s]));

// src/server/listingFetch.ts
var UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 180news/1.0 (+https://180news.co.za)";
var SMARTRECRUITERS = ["SGS", "AccorHotel", "AbbVie", "Experian", "Wise"];
var GREENHOUSE = [
  { board: "luno", name: "Luno" },
  { board: "entersekt", name: "Entersekt" },
  { board: "offerzen", name: "OfferZen" },
  { board: "2u", name: "2U" }
];
var SA_TOWNS = ["Cape Town", "Johannesburg", "Durban", "Pretoria", "Stellenbosch", "Sandton", "Midrand", "Centurion", "Gqeberha", "Bloemfontein"];
var PROVINCES = {
  "eastern cape": "Eastern Cape",
  "free state": "Free State",
  gauteng: "Gauteng",
  "kwazulu natal": "KwaZulu-Natal",
  "kwazulu-natal": "KwaZulu-Natal",
  limpopo: "Limpopo",
  mpumalanga: "Mpumalanga",
  "northern cape": "Northern Cape",
  "north west": "North West",
  "western cape": "Western Cape"
};
var env = (name) => (process.env[name] ?? "").trim();
var obj = (v) => v && typeof v === "object" && !Array.isArray(v) ? v : {};
var arr = (v) => Array.isArray(v) ? v : [];
var str = (v) => typeof v === "string" ? htmlToText(v) : typeof v === "number" ? String(v) : "";
function clip(text, max) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${cut.slice(0, space > max * 0.6 ? space : max).replace(/[\s,;:.–—-]+$/, "")}\u2026`;
}
function time(v) {
  const ms = typeof v === "string" ? Date.parse(v) : NaN;
  return Number.isFinite(ms) && ms > 0 ? ms : null;
}
function sast(local) {
  if (typeof local !== "string") return null;
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(:\d{2})?/.exec(local.trim());
  return m ? time(`${m[1]}T${m[2]}${m[3] ?? ":00"}+02:00`) : null;
}
var sastDay = (ms) => new Date(ms + 2 * 36e5).toISOString().slice(0, 10);
var sastHour = (ms) => new Date(ms + 2 * 36e5).getUTCHours();
async function request(url, timeoutMs, accept) {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: accept }, redirect: "follow", signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}
async function getJson(url, timeoutMs = 8e3) {
  const res = await request(url, timeoutMs, "application/json");
  if (!(res.headers.get("content-type") ?? "").includes("json")) throw new Error("Unexpected response");
  return res.json();
}
function make(sourceId, kind, draft) {
  const title = clip(draft.title.trim(), 160);
  const link = safeUrl(typeof draft.link === "string" ? draft.link : void 0);
  if (!title || !link) return null;
  const image = safeUrl(typeof draft.image === "string" ? draft.image : void 0);
  const published = draft.published && draft.published > 0 ? Math.min(draft.published, Date.now()) : null;
  const { who, where, when, how, until, allDay } = draft.listing;
  return {
    id: hashId(`${sourceId}|${link}|${when ?? ""}`),
    title,
    link,
    summary: clip((draft.summary ?? "").trim(), 280),
    ...image ? { image } : {},
    published,
    feedId: `list-${sourceId}`,
    sourceId,
    section: kind,
    listing: {
      who: clip(who.trim(), 90),
      where: clip(where.trim(), 60),
      ...when ? { when } : {},
      ...how ? { how: clip(how.trim(), 120) } : {},
      ...until && when && until > when ? { until } : {},
      ...allDay ? { allDay: true } : {}
    }
  };
}
var MAX_POST_AGE_MS = 120 * 24 * 60 * 60 * 1e3;
var keep = (items, limit, maxAgeMs = Infinity) => {
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  const oldest = Date.now() - maxAgeMs;
  for (const item of items) {
    if (!item || seen.has(item.id) || (item.published ?? Infinity) < oldest) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out.slice(0, limit);
};
async function gather(jobs) {
  const settled = await Promise.allSettled(jobs);
  const good = settled.filter((r) => r.status === "fulfilled");
  if (!good.length) throw settled[0]?.reason ?? new Error("Request failed");
  return good.flatMap((r) => r.value);
}
async function dpsa() {
  const base = "https://www.dpsa.gov.za";
  const index = await (await request(`${base}/newsroom/psvc/`, 4500, "text/html")).text();
  let latest = null;
  for (const m of index.matchAll(/href=["'](\/newsroom\/psvc\/circular-(\d+)-of-(\d{4})\/?)["']/g)) {
    const found = { path: m[1], number: Number(m[2]), year: Number(m[3]) };
    if (!latest || found.year > latest.year) latest = found;
  }
  if (!latest) throw new Error("No circular found");
  const page = await (await request(base + latest.path, 4500, "text/html")).text();
  const circular = `Public Service Vacancy Circular ${latest.number} of ${latest.year}`;
  const posted = /Posting Date:\s*(?:<[^>]+>\s*)*(\d{1,2} [A-Za-z]+ \d{4})/.exec(page)?.[1];
  const published = posted ? time(`${posted} 08:00 GMT+0200`) : null;
  const summary = `Posts advertised in ${circular}${posted ? `, posted on ${posted}` : ""}. The closing date and how to apply are given with each post in the document.`;
  const items = [];
  for (const m of page.matchAll(/<a[^>]+href=["'](https?:\/\/www\.dpsa\.gov\.za\/dpsa2g\/documents\/vacancies\/\d{4}\/\d+\/[a-z]+\.(?:pdf|docx?))["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const name = htmlToText(m[2]);
    if (!name) continue;
    const province = PROVINCES[name.toLowerCase()];
    const body = name.charAt(0).toUpperCase() + name.slice(1);
    items.push(
      make("dpsa", "vacancies", {
        title: province ? `Public service posts: ${province} provincial administration` : `Public service posts: ${body}`,
        link: m[1],
        summary,
        published,
        listing: { who: province ? `${province} provincial administration` : body, where: province ?? "National" }
      })
    );
  }
  if (!items.length) throw new Error("Circular has no departments");
  return keep(items, 60);
}
var GOVPOSTS = "https://govposts.co.za";
var GOVPOSTS_PROVINCES = {
  national: "National",
  gauteng: "Gauteng",
  "kwazulu-natal": "KwaZulu-Natal",
  "western-cape": "Western Cape",
  "eastern-cape": "Eastern Cape",
  limpopo: "Limpopo",
  mpumalanga: "Mpumalanga",
  "free-state": "Free State",
  "north-west": "North West",
  "northern-cape": "Northern Cape"
};
var GOVPOSTS_PER_PROVINCE = 6;
var GOVPOSTS_PER_DEPARTMENT = 2;
var MONTH_NAMES = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
var SMALL_WORDS = /* @__PURE__ */ new Set(["of", "and", "the", "for", "in", "on", "to"]);
function departmentName(raw) {
  const name = raw.replace(/^PROVINCIAL ADM\w*:\s*/i, "").trim();
  if (name !== name.toUpperCase()) return name;
  return name.toLowerCase().replace(/[a-z][a-z']*/g, (word, at) => at > 0 && SMALL_WORDS.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)).replace(/\bKwazulu\b/g, "KwaZulu");
}
function govPostsFrom(posts, province) {
  const perDepartment = /* @__PURE__ */ new Map();
  const chosen = [];
  for (const post of posts) {
    if (chosen.length >= GOVPOSTS_PER_PROVINCE) break;
    if (!post.title || !post.closes || post.closes < Date.now()) continue;
    const taken = perDepartment.get(post.department) ?? 0;
    if (taken >= GOVPOSTS_PER_DEPARTMENT) continue;
    perDepartment.set(post.department, taken + 1);
    chosen.push(post);
  }
  return chosen.map(
    (post) => make("govposts", "vacancies", {
      title: post.title,
      link: post.link,
      // Some circulars run the reference number into the centre; keep it short so the salary still shows.
      summary: [clip(post.centre, 90), post.salary].filter(Boolean).join(" \xB7 "),
      published: post.published,
      listing: { who: post.department || "Public service", where: province, when: post.closes ?? void 0 }
    })
  );
}
async function govPostsApi(key, slug) {
  const res = await fetch(`${GOVPOSTS}/api/v1/jobs?province=${slug}&limit=30`, {
    headers: { "User-Agent": UA, Accept: "application/json", Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(8e3)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return arr(obj(await res.json()).data).map((raw) => {
    const job = obj(raw);
    const day = typeof job.closing_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(job.closing_date) ? job.closing_date : "";
    const hour = typeof job.closing_time === "string" && /^\d{2}:\d{2}$/.test(job.closing_time) ? job.closing_time : "23:59";
    return {
      title: str(job.title),
      link: job.url,
      department: departmentName(str(job.department)),
      centre: str(job.centre),
      salary: str(job.salary),
      closes: day ? time(`${day}T${hour}:00+02:00`) : null,
      published: null
    };
  });
}
async function govPostsFeed(slug, province) {
  const xml = await (await request(`${GOVPOSTS}/feeds/province/${slug}.xml`, 8e3, "application/rss+xml, application/xml")).text();
  const tag = (block, name) => htmlToText(decodeEntities(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`).exec(block)?.[1] ?? ""));
  const posts = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const parts = tag(m[1], "description").split(" \xB7 ").map((part) => part.trim());
    const closing = /^Closes\s+(?:[A-Za-z]+\s+)?(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(parts.find((part) => part.startsWith("Closes ")) ?? "");
    const month = closing ? MONTH_NAMES.indexOf(closing[2].toLowerCase()) : -1;
    posts.push({
      title: tag(m[1], "title"),
      // The guid is the job's own page; the link carries tracking tags.
      link: tag(m[1], "guid") || tag(m[1], "link").split("?")[0],
      department: departmentName(parts[0] ?? ""),
      centre: (parts[1] ?? "").replace(new RegExp(`,\\s*${province}$`, "i"), "").replace(/[.,\s]+$/, ""),
      salary: parts.find((part) => /^R\s?\d/.test(part)) ?? "",
      // The feed gives the day only: the post is open until the end of it, South African time.
      closes: closing && month >= 0 ? Date.UTC(Number(closing[3]), month, Number(closing[1]), 21, 59, 59) : null,
      published: time(tag(m[1], "pubDate"))
    });
  }
  return posts;
}
async function govPosts() {
  const key = env("GOVPOSTS_API_KEY");
  const items = await gather(
    Object.entries(GOVPOSTS_PROVINCES).map(async ([slug, province]) => {
      const posts = await (key ? govPostsApi(key, slug).catch(() => govPostsFeed(slug, province)) : govPostsFeed(slug, province));
      return govPostsFrom(posts, province);
    })
  );
  return keep(items.sort((a, b) => (a?.listing?.when ?? 0) - (b?.listing?.when ?? 0)), 60);
}
async function smartRecruiters() {
  const items = await gather(
    SMARTRECRUITERS.map(async (company) => {
      const data = obj(await getJson(`https://api.smartrecruiters.com/v1/companies/${company}/postings?country=za&limit=40`));
      return arr(data.content).map((raw) => {
        const p = obj(raw);
        const location = obj(p.location);
        const id = str(p.id);
        const employer = obj(p.company);
        const facts = [obj(p.typeOfEmployment).label, obj(p.department).label, obj(p.experienceLevel).label].map(str).filter(Boolean);
        return make("smartrecruiters", "vacancies", {
          title: str(p.name),
          link: id ? `https://jobs.smartrecruiters.com/${encodeURIComponent(str(employer.identifier) || company)}/${encodeURIComponent(id)}` : void 0,
          summary: facts.join(" \xB7 "),
          published: time(p.releasedDate),
          listing: {
            who: str(employer.name) === "AccorHotel" ? "Accor" : str(employer.name) || company,
            where: location.remote === true ? "Remote" : str(location.city) || str(location.region) || "South Africa"
          }
        });
      });
    })
  );
  return keep(items.sort((a, b) => (b?.published ?? 0) - (a?.published ?? 0)), 70, MAX_POST_AGE_MS);
}
async function greenhouse() {
  const items = await gather(
    GREENHOUSE.map(async ({ board, name }) => {
      const data = obj(await getJson(`https://boards-api.greenhouse.io/v1/boards/${board}/jobs`));
      return arr(data.jobs).map((raw) => {
        const job = obj(raw);
        const place = str(obj(job.location).name);
        const town = SA_TOWNS.find((t) => place.includes(t));
        if (!town && !/South Africa|Gauteng|Western Cape|KwaZulu/i.test(place)) return null;
        return make("greenhouse", "vacancies", {
          title: str(job.title),
          link: job.absolute_url,
          summary: place && place !== town ? `Based in ${place}.` : "",
          published: time(job.first_published) ?? time(job.updated_at),
          listing: { who: name, where: town ?? "South Africa" }
        });
      });
    })
  );
  return keep(items.sort((a, b) => (b?.published ?? 0) - (a?.published ?? 0)), 40, MAX_POST_AGE_MS);
}
async function jobicy() {
  const data = obj(await getJson("https://jobicy.com/api/jobs?count=30&geo=anywhere"));
  const items = arr(data.jobs).map((raw) => {
    const job = obj(raw);
    if (!/anywhere|worldwide|south africa|\bafrica\b|\bemea\b/i.test(str(job.jobGeo))) return null;
    const kind = arr(job.jobType).map(str).filter(Boolean).join(", ");
    return make("jobicy", "vacancies", {
      title: str(job.jobTitle),
      link: job.url,
      summary: [kind ? `${kind}, remote.` : "Remote.", str(job.jobExcerpt)].filter(Boolean).join(" "),
      published: time(job.pubDate),
      listing: { who: str(job.companyName), where: "Remote" }
    });
  });
  return keep(items, 12);
}
async function adzuna() {
  const query = new URLSearchParams({ app_id: env("ADZUNA_APP_ID"), app_key: env("ADZUNA_APP_KEY"), results_per_page: "50", sort_by: "date", "content-type": "application/json" });
  const data = obj(await getJson(`https://api.adzuna.com/v1/api/jobs/za/search/1?${query}`));
  const items = arr(data.results).map((raw) => {
    const job = obj(raw);
    const location = obj(job.location);
    const area = arr(location.area).map(str).filter(Boolean);
    return make("adzuna", "vacancies", {
      title: str(job.title),
      link: job.redirect_url,
      summary: str(job.description),
      published: time(job.created),
      listing: { who: str(obj(job.company).display_name), where: area[area.length - 1] ?? (str(location.display_name).split(",")[0] || "South Africa") }
    });
  });
  return keep(items, 50);
}
var SHOWS = /music|concert|live\b|band\b|jazz|choir|carols|orchestra|opera|festival|comedy|\bdj\b|party|entertainment|cinema|film|theatre|dance|ballet|show\b/i;
var NOT_SHOWS = /\b(hike|trail|walk|run|workshop|tasting)\b/i;
var TRIBE = [
  { id: "artscape", host: "www.artscape.co.za", venue: "Artscape Theatre Centre", town: "Cape Town", fixedTown: true },
  { id: "statetheatre", host: "www.statetheatre.co.za", venue: "South African State Theatre", town: "Pretoria", fixedTown: true },
  { id: "stellenbosch", host: "www.visitstellenbosch.org", venue: "", town: "Stellenbosch", only: SHOWS }
];
async function tribe(site) {
  const data = obj(await getJson(`https://${site.host}/wp-json/tribe/events/v1/events?per_page=50&start_date=now`));
  const items = arr(data.events).map((raw) => {
    const e = obj(raw);
    const title = str(e.title);
    const categories = arr(e.categories).map((c) => str(obj(c).name)).filter(Boolean);
    if (site.only && (!site.only.test(`${title} ${categories.join(" ")}`) || NOT_SHOWS.test(title))) return null;
    const when = sast(e.start_date);
    if (!when) return null;
    const end = sast(e.end_date);
    const venue = obj(e.venue);
    const hall = str(venue.venue);
    const city = /\d/.test(str(venue.city)) ? "" : str(venue.city);
    const allDay = e.all_day === true || sastHour(when) < 9;
    return make(site.id, "gigs", {
      title,
      link: e.url,
      summary: clip(str(e.excerpt) || str(e.description), 240) || categories.join(" \xB7 "),
      image: obj(e.image).url,
      published: time(typeof e.date_utc === "string" ? `${e.date_utc.replace(" ", "T")}Z` : void 0),
      listing: {
        who: site.fixedTown ? [site.venue, hall].filter(Boolean).join(", ") : hall || site.venue,
        where: site.fixedTown ? site.town : city || site.town,
        when,
        how: str(e.cost),
        ...end && sastDay(end) > sastDay(when) ? { until: end } : {},
        allDay
      }
    });
  });
  return keep(items, 40);
}
async function ticketmaster() {
  const query = new URLSearchParams({ apikey: env("TICKETMASTER_API_KEY"), countryCode: "ZA", size: "100", sort: "date,asc" });
  const data = obj(await getJson(`https://app.ticketmaster.com/discovery/v2/events.json?${query}`));
  const items = arr(obj(data._embedded).events).map((raw) => {
    const e = obj(raw);
    const start = obj(obj(e.dates).start);
    const noTime = start.noSpecificTime === true || start.timeTBA === true || !start.localTime;
    const when = noTime ? sast(`${str(start.localDate)} 00:00`) : time(start.dateTime) ?? sast(`${str(start.localDate)} ${str(start.localTime)}`);
    if (!when) return null;
    const venue = obj(arr(obj(e._embedded).venues)[0]);
    const price = obj(arr(e.priceRanges)[0]);
    const min = typeof price.min === "number" ? price.min : null;
    const max = typeof price.max === "number" ? price.max : null;
    const rand = (n) => `R${Math.round(n)}`;
    const kind = obj(arr(e.classifications)[0]);
    const picture = arr(e.images).map(obj).filter((i) => typeof i.url === "string" && typeof i.width === "number").sort((a, b) => Math.abs(a.width - 800) - Math.abs(b.width - 800))[0];
    return make("ticketmaster", "gigs", {
      title: str(e.name),
      link: e.url,
      summary: [str(obj(kind.segment).name), str(obj(kind.genre).name)].filter((s) => s && s !== "Undefined").join(" \xB7 "),
      image: picture?.url,
      listing: {
        who: str(venue.name),
        where: str(obj(venue.city).name) || "South Africa",
        when,
        how: min === null ? "" : max !== null && max > min ? `${rand(min)} \u2013 ${rand(max)}` : rand(min),
        allDay: noTime
      }
    });
  });
  return keep(items, 100);
}
async function quicket() {
  const query = new URLSearchParams({ api_key: env("QUICKET_API_KEY"), pageSize: "100" });
  const data = obj(await getJson(`https://api.quicket.co.za/api/events?${query}`));
  const local = (v) => typeof v === "string" && /(?:Z|[+-]\d{2}:?\d{2})$/.test(v.trim()) ? time(v) : sast(v);
  const items = arr(data.results).map((raw) => {
    const e = obj(raw);
    const when = local(e.startDate);
    if (!when) return null;
    const end = local(e.endDate);
    const venue = obj(e.venue);
    const locality = obj(e.locality);
    const country = str(locality.levelOne);
    if (country && !/south africa/i.test(country)) return null;
    const prices = arr(e.tickets).map((t) => obj(t).price).filter((p) => typeof p === "number");
    const low = prices.length ? Math.min(...prices) : null;
    return make("quicket", "gigs", {
      title: str(e.name),
      link: e.url,
      summary: clip(str(e.description), 240),
      image: e.imageUrl,
      listing: {
        who: str(venue.name),
        where: str(locality.levelThree) || str(venue.addressLine2) || str(locality.levelTwo) || "South Africa",
        when,
        how: low === null ? "" : low === 0 ? "Free" : `From R${Math.round(low)}`,
        ...end && sastDay(end) > sastDay(when) ? { until: end } : {}
      }
    });
  });
  return keep(items.sort((a, b) => (a?.listing?.when ?? 0) - (b?.listing?.when ?? 0)), 100);
}
var READERS = {
  govposts: { read: govPosts },
  dpsa: { read: dpsa },
  smartrecruiters: { read: smartRecruiters },
  greenhouse: { read: greenhouse },
  jobicy: { read: jobicy },
  adzuna: { keys: ["ADZUNA_APP_ID", "ADZUNA_APP_KEY"], read: adzuna },
  ticketmaster: { keys: ["TICKETMASTER_API_KEY"], read: ticketmaster },
  quicket: { keys: ["QUICKET_API_KEY"], read: quicket },
  ...Object.fromEntries(TRIBE.map((site) => [site.id, { read: () => tribe(site) }]))
};
function describe(err) {
  if (err instanceof Error) {
    if (err.name === "TimeoutError" || err.name === "AbortError") return "Timed out";
    return err.message.slice(0, 120);
  }
  return "Request failed";
}
var FRESH_MS = 30 * 6e4;
var KEEP_ON_ERROR_MS = 12 * 60 * 6e4;
var RETRY_MS = 5 * 6e4;
var memory = /* @__PURE__ */ new Map();
var failed = /* @__PURE__ */ new Map();
async function readSource(id) {
  const reader = READERS[id];
  if (!reader) return { state: { ok: false, count: 0, error: "No reader" }, items: [] };
  if (reader.keys?.some((name) => !env(name))) return { state: { ok: false, count: 0, off: true }, items: [] };
  const kept = memory.get(id);
  if (kept && Date.now() - kept.at < FRESH_MS) return { state: { ok: true, count: kept.items.length }, items: kept.items };
  const lastFailure = failed.get(id);
  let error = lastFailure && Date.now() - lastFailure.at < RETRY_MS ? lastFailure.error : "";
  if (!error) {
    try {
      const items = await reader.read();
      memory.set(id, { at: Date.now(), items });
      failed.delete(id);
      return { state: { ok: true, count: items.length }, items };
    } catch (err) {
      error = describe(err);
      failed.set(id, { at: Date.now(), error });
    }
  }
  if (kept && Date.now() - kept.at < KEEP_ON_ERROR_MS) return { state: { ok: true, count: kept.items.length, error }, items: kept.items };
  return { state: { ok: false, count: 0, error }, items: [] };
}
async function readListings() {
  const out = { generatedAt: Date.now(), sources: {}, items: [] };
  const results = await Promise.all(LISTING_SOURCES.map((source) => readSource(source.id)));
  LISTING_SOURCES.forEach((source, i) => {
    out.sources[source.id] = results[i].state;
    out.items.push(...results[i].items);
  });
  return out;
}

// src/server/listings.ts
async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method && req.method !== "GET" && req.method !== "HEAD") {
    res.statusCode = 405;
    res.setHeader("Allow", "GET, HEAD");
    res.end(JSON.stringify({ error: "Method not allowed" }));
    return;
  }
  const body = await readListings();
  const states = Object.values(body.sources).filter((s) => !s.off);
  const failures = states.filter((s) => !s.ok).length;
  res.setHeader(
    "Cache-Control",
    failures === 0 ? "public, s-maxage=1800, stale-while-revalidate=7200" : failures < states.length ? "public, s-maxage=300, stale-while-revalidate=900" : "public, s-maxage=30"
  );
  res.statusCode = 200;
  res.end(JSON.stringify(body));
}
export {
  handler as default
};
