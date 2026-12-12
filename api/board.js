// src/lib/board.ts
var SOCCER_LEAGUES = [
  { id: "rsa.1", name: "SA Premiership", home: "https://www.espn.com/soccer/league/_/name/rsa.1" },
  { id: "eng.1", name: "English Premier League", home: "https://www.espn.com/soccer/league/_/name/eng.1" }
];
var LOTTO_SOURCES = {
  lotteryresults: { name: "LotteryResults.co.za", home: "https://www.lotteryresults.co.za/" },
  lottery: { name: "Lottery.co.za", home: "https://www.lottery.co.za/results" }
};
function isBusy(matches, now) {
  return matches.some((m) => m.state === "live" || m.state === "pre" && m.start - now < 15 * 6e4 && now - m.start < 3 * 60 * 6e4);
}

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
var MAX_AGE_MS = 21 * 24 * 60 * 60 * 1e3;

// src/server/boardFetch.ts
var UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
var DAY_MS = 24 * 60 * 60 * 1e3;
async function request(url, accept, timeoutMs = 9e3) {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: accept }, redirect: "follow", signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}
function describe(err) {
  if (err instanceof Error) return err.name === "TimeoutError" || err.name === "AbortError" ? "Timed out" : err.message.slice(0, 100);
  return "Request failed";
}
var sastDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Johannesburg", year: "numeric", month: "2-digit", day: "2-digit" });
var LOTTO_GAMES = ["Lotto", "Lotto Plus 1", "Lotto Plus 2", "Lotto 5 Max", "PowerBall", "PowerBall Plus", "PowerBall XTRA", "Daily Lotto", "Daily Lotto Plus"];
var MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
var LOTTO_MAX_AGE_DAYS = 8;
function drawDate(text2) {
  const m = /(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/.exec(text2);
  if (!m) return null;
  const month = MONTHS.indexOf(m[2].toLowerCase());
  const day = Number(m[1]);
  const year = Number(m[3]);
  if (month < 0 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month, day));
  if (date.getUTCMonth() !== month) return null;
  return date.toISOString().slice(0, 10);
}
var bonusLabel = (game) => /powerball/i.test(game) ? "PowerBall" : "Bonus ball";
var inOrder = (draws) => draws.sort((a, b) => LOTTO_GAMES.indexOf(a.game) - LOTTO_GAMES.indexOf(b.game));
function isRecent(date, now) {
  const age = (Date.parse(`${sastDay.format(now)}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / DAY_MS;
  return age >= -1 && age <= LOTTO_MAX_AGE_DAYS;
}
var RESULTS_SITE_GAMES = {
  ZA_lotto: "Lotto",
  ZA_lottoplus: "Lotto Plus 1",
  ZA_lottoplus2: "Lotto 5 Max",
  ZA_powerball: "PowerBall",
  ZA_powerballplus: "PowerBall XTRA",
  ZA_dailylotto: "Daily Lotto"
};
function parseResultsSite(html, now = Date.now()) {
  const draws = [];
  for (const chunk of html.split(/class="c-results-card c-results-card--/).slice(1)) {
    const game = RESULTS_SITE_GAMES[/^[\w-]+/.exec(chunk)?.[0] ?? ""];
    if (!game || draws.some((d) => d.game === game)) continue;
    const card = chunk.split("c-results-card__footer")[0];
    const dated = /c-results-card__date-date">\s*(\d{2})\/(\d{2})\/(\d{4})/.exec(card);
    if (!dated) continue;
    const date = `${dated[3]}-${dated[2]}-${dated[1]}`;
    if (Number.isNaN(Date.parse(`${date}T00:00:00Z`)) || !isRecent(date, now)) continue;
    const balls = [];
    let bonus;
    for (const m of card.matchAll(/<div class="c-ball js-ball([^"]*)">\s*<span class="c-ball__text js-ball__text">\s*(\d{1,2})\s*<\/span>/g)) {
      const n = Number(m[2]);
      if (n < 1) continue;
      if (/-bonus\b/.test(m[1])) bonus ??= n;
      else balls.push(n);
    }
    if (balls.length < 5 || balls.length > 7) continue;
    balls.sort((a, b) => a - b);
    draws.push({ game, date, balls, ...bonus !== void 0 ? { bonus, bonusLabel: bonusLabel(game) } : {} });
  }
  return inOrder(draws);
}
function parseLotto(html, now = Date.now()) {
  const draws = [];
  for (const block of html.split(/class="resultBox\b/).slice(1)) {
    const heading = /<h2[^>]*>([\s\S]*?)<\/h2>/.exec(block);
    const game = heading ? htmlToText(heading[1]).replace(/\s+Results$/i, "") : "";
    if (!LOTTO_GAMES.includes(game) || draws.some((d) => d.game === game)) continue;
    const dated = /class="smallerHeading"[^>]*>([^<]+)</.exec(block);
    const date = dated ? drawDate(dated[1]) : null;
    if (!date || !isRecent(date, now)) continue;
    const balls = [];
    let bonus;
    for (const m of block.matchAll(/<div class="result\b([^"]*)">\s*(\d{1,2})\s*<\/div>/g)) {
      const n = Number(m[2]);
      if (n < 1 || n > 99) continue;
      if (/bonus-ball|-powerball/.test(m[1])) bonus ??= n;
      else if (/-ball\b/.test(m[1])) balls.push(n);
    }
    if (balls.length < 5 || balls.length > 7) continue;
    const number = /Draw:\s*(\d{1,6})/.exec(block);
    balls.sort((a, b) => a - b);
    draws.push({ game, date, ...number ? { draw: number[1] } : {}, balls, ...bonus !== void 0 ? { bonus, bonusLabel: bonusLabel(game) } : {} });
  }
  return inOrder(draws);
}
var LOTTO_READERS = [
  { id: "lotteryresults", parse: parseResultsSite },
  { id: "lottery", parse: parseLotto }
];
async function readLotto() {
  let error = "No results found";
  for (const { id, parse } of LOTTO_READERS) {
    try {
      const draws = parse(await (await request(LOTTO_SOURCES[id].home, "text/html")).text());
      if (draws.length) return { ok: true, draws, source: id };
    } catch (err) {
      error = describe(err);
    }
  }
  return { ok: false, draws: [], error };
}
var obj = (v) => v && typeof v === "object" && !Array.isArray(v) ? v : {};
var list = (v) => Array.isArray(v) ? v : [];
var text = (v, max = 80) => typeof v === "string" ? htmlToText(v).slice(0, max) : "";
var CALLED_OFF = /POSTPONED|CANCEL|ABANDON|SUSPENDED|FORFEIT/;
function team(raw, scored) {
  const side = obj(raw);
  const club = obj(side.team);
  const name = text(club.displayName) || text(club.name);
  if (!name) return null;
  const crest = typeof club.logo === "string" ? /^https:\/\/a\.espncdn\.com(\/i\/teamlogos\/[\w/-]+\.png)$/.exec(club.logo) : null;
  const logo = crest ? `https://a.espncdn.com/combiner/i?img=${crest[1]}&h=48&w=48` : void 0;
  const score = scored && /^\d{1,2}$/.test(String(side.score ?? "")) ? Number(side.score) : void 0;
  return { name, ...logo ? { logo } : {}, ...score !== void 0 ? { score } : {} };
}
function toMatch(raw, league) {
  const event = obj(raw);
  const comp = obj(list(event.competitions)[0]);
  const id = text(event.id, 24);
  const start = Date.parse(String(comp.date ?? event.date ?? ""));
  if (!id || Number.isNaN(start)) return null;
  const status = obj(comp.status ?? event.status);
  const type = obj(status.type);
  const code = String(type.name ?? "");
  const state = CALLED_OFF.test(code) ? "off" : type.state === "in" ? "live" : type.state === "post" ? "done" : "pre";
  const label = state === "off" ? text(type.description, 20) || "Postponed" : state === "done" ? text(type.shortDetail, 12) || "FT" : state === "live" ? /HALFTIME/.test(code) ? "HT" : text(status.displayClock, 10) || text(type.shortDetail, 12) || "Live" : "";
  const sides = list(comp.competitors);
  const scored = state === "live" || state === "done";
  const home = team(sides.find((s) => obj(s).homeAway === "home"), scored);
  const away = team(sides.find((s) => obj(s).homeAway === "away"), scored);
  if (!home || !away) return null;
  const ground = obj(comp.venue);
  const venue = text(ground.fullName);
  const city = text(obj(ground.address).city).replace(/,\s*South Africa$/i, "");
  return { id, league: league.id, start, state, status: label, home, away, ...venue ? { venue } : {}, ...city ? { city } : {} };
}
var DAYS_BACK = 2;
var DAYS_AHEAD = 4;
async function readLeague(league, now) {
  const base = `https://site.api.espn.com/apis/site/v2/sports/soccer/${league.id}/scoreboard`;
  const getJson = async (url) => obj(await (await request(url, "application/json")).json());
  const first = await getJson(base);
  const days = list(obj(list(first.leagues)[0]).calendar).filter((d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}/.test(d)).map((d) => d.slice(0, 10));
  const today = sastDay.format(now);
  const wanted = [...days.filter((d) => d < today).slice(-DAYS_BACK), ...days.filter((d) => d >= today).slice(0, DAYS_AHEAD)];
  const pages = await Promise.all(wanted.map((day) => getJson(`${base}?dates=${day.replace(/-/g, "")}`).catch(() => null)));
  if (wanted.length > 0 && pages.every((p) => p === null)) throw new Error("Match days could not be read");
  const byId = /* @__PURE__ */ new Map();
  for (const page of [first, ...pages]) {
    for (const event of list(page?.events)) {
      const match = toMatch(event, league);
      if (match) byId.set(match.id, match);
    }
  }
  return [...byId.values()].sort((a, b) => a.start - b.start);
}
async function readSoccer(now) {
  const results = await Promise.all(SOCCER_LEAGUES.map((league) => readLeague(league, now).catch((err) => describe(err))));
  const matches = results.flatMap((r) => typeof r === "string" ? [] : r);
  const failed = results.filter((r) => typeof r === "string");
  if (matches.length === 0) return { ok: false, matches: [], error: failed[0] ?? "No fixtures found" };
  return { ok: true, matches, ...failed.length ? { error: failed[0] } : {} };
}
async function readBoard() {
  const now = Date.now();
  const [lotto, soccer] = await Promise.all([readLotto(), readSoccer(now)]);
  return { generatedAt: now, lotto, soccer };
}

// src/server/board.ts
async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method && req.method !== "GET" && req.method !== "HEAD") {
    res.statusCode = 405;
    res.setHeader("Allow", "GET, HEAD");
    res.end(JSON.stringify({ error: "Method not allowed" }));
    return;
  }
  const body = await readBoard();
  const good = Number(body.lotto.ok) + Number(body.soccer.ok);
  res.setHeader(
    "Cache-Control",
    good === 0 ? "public, s-maxage=30" : isBusy(body.soccer.matches, body.generatedAt) ? "public, s-maxage=60, stale-while-revalidate=30" : good === 2 ? "public, s-maxage=600, stale-while-revalidate=300" : "public, s-maxage=120, stale-while-revalidate=120"
  );
  res.statusCode = 200;
  res.end(JSON.stringify(body));
}
export {
  handler as default
};
