"use strict";

// Optional: paste a free key from https://restcountries.com/sign-up
// A key in front-end code is visible to visitors: do not publish it on GitHub.
const API_KEY = "";

const V5_URL = "https://api.restcountries.com/countries/v5";
const DATA_URL = "https://raw.githubusercontent.com/mledoze/countries/master/countries.json";
const POP_URL = "https://api.worldbank.org/v2/country/all/indicator/SP.POP.TOTL?format=json&mrnev=1&per_page=400";
const CONTINENTS = ["All", "Africa", "Asia", "Europe", "North America", "South America", "Oceania", "Antarctica"];
const NA = "Not available";

const $ = (id) => document.getElementById(id);
let countries = [];
let continent = "All";

async function getJSON(url, options = {}) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return response.json();
}

const continentOf = (region, subregion) => {
  if (region === "Americas") return subregion === "South America" ? "South America" : "North America";
  if (region === "Antarctic") return "Antarctica";
  return region || NA;
};

// Backup source has no timezones, so they come from the countries-and-timezones library.
const zonesFor = (code) => {
  const zones = window.ct?.getTimezonesForCountry(code) || [];
  return [...new Set(zones.map((z) => `UTC${z.utcOffsetStr}`))].sort();
};

// Both sources are converted to the same object shape.
function normalize(c) {
  const code2 = c.codes?.alpha_2 || c.cca2 || "";
  return {
    code: c.codes?.alpha_3 || c.cca3 || "",
    name: c.names?.common || c.name?.common || NA,
    official: c.names?.official || c.name?.official || NA,
    capital: (c.capitals?.map((x) => x.name) || c.capital || []).filter(Boolean).join(", ") || NA,
    population: c.population ?? null,
    continent: continentOf(c.region, c.subregion),
    subregion: c.subregion || NA,
    area: c.area?.kilometers ?? (c.area >= 0 ? c.area : null),
    languages: Object.values(c.languages || {}).map((l) => l.name || l).join(", ") || NA,
    currencies: Object.values(c.currencies || {}).map((x) => x.name).filter(Boolean).join(", ") || NA,
    borders: c.borders || [],
    region: c.region || NA,
    timezones: (c.timezones?.length ? c.timezones : zonesFor(code2)).join(", ") || NA,
    maps: c.links?.google_maps || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.names?.common || c.name?.common || "")}`,
    flag: c.flag?.url_png || (code2 ? `https://flagcdn.com/w320/${code2.toLowerCase()}.png` : "")
  };
}

async function fetchV5() {
  const all = [];
  let more = true;
  for (let offset = 0; more; offset += 100) {
    const { data } = await getJSON(`${V5_URL}?limit=100&offset=${offset}`, {
      headers: { Authorization: `Bearer ${API_KEY}` }
    });
    all.push(...data.objects);
    more = data.meta.more;
  }
  return all;
}

async function fetchPublic() {
  const [list, pop] = await Promise.all([
    getJSON(DATA_URL),
    getJSON(POP_URL).catch(() => null) // the app still works without population
  ]);
  const byCode = new Map((pop?.[1] || []).map((row) => [row.countryiso3code, row.value]));
  if (!byCode.size) showNotice("Population figures could not be loaded. Reload the page to try again.");
  // The World Bank uses XKX for Kosovo, this dataset uses UNK.
  return list.map((c) => ({ ...c, population: byCode.get(c.cca3 === "UNK" ? "XKX" : c.cca3) ?? null }));
}

function showNotice(text) {
  $("notice").textContent = text;
  $("notice").hidden = false;
}

async function load() {
  $("loader").hidden = false;
  $("error").hidden = $("notice").hidden = true;
  try {
    let raw, source = "REST Countries v5";
    if (API_KEY) {
      try { raw = await fetchV5(); }
      catch (err) {
        console.warn(err);
        showNotice("REST Countries did not respond, so public backup data is shown. Check your API key.");
      }
    }
    if (!raw) {
      raw = await fetchPublic();
      source = "mledoze/countries, World Bank (latest population) and FlagCDN";
    }
    countries = raw.map(normalize);
    $("source").textContent = `Data: ${source}`;
    render();
  } catch (err) {
    console.error(err);
    $("errorText").textContent = "Countries could not be loaded. Check your internet connection, then try again.";
    $("error").hidden = false;
  } finally {
    $("loader").hidden = true;
  }
}

// Escape API text before putting it into HTML.
const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
const num = (n) => (n === null ? NA : n.toLocaleString("en-US"));
const plain = (s) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

function visibleCountries() {
  const query = plain($("search").value.trim());
  const sort = $("sort").value;
  return countries
    .filter((c) => (continent === "All" || c.continent === continent) && plain(c.name).includes(query))
    .sort((a, b) => {
      if (sort === "az") return a.name.localeCompare(b.name);
      if (sort === "za") return b.name.localeCompare(a.name);
      // Unknown populations always go last.
      if (a.population === null || b.population === null) return (a.population === null) - (b.population === null);
      return sort === "popAsc" ? a.population - b.population : b.population - a.population;
    });
}

function render() {
  if (!countries.length) return;
  const list = visibleCountries();
  $("grid").innerHTML = list.map((c) => `
    <button class="card" data-code="${esc(c.code)}">
      <img src="${esc(c.flag)}" alt="Flag of ${esc(c.name)}" loading="lazy">
      <div>
        <h3>${esc(c.name)}</h3>
        <p>Capital: ${esc(c.capital)}</p>
        <p>Population: ${num(c.population)}</p>
      </div>
    </button>`).join("");
  const known = list.filter((c) => c.population !== null);
  const total = known.reduce((sum, c) => sum + c.population, 0);
  const top = [...known].sort((a, b) => b.population - a.population)[0];
  $("statCount").textContent = `${list.length} of ${countries.length}`;
  $("statPop").textContent = known.length ? num(total) : NA;
  $("statTop").textContent = top ? top.name : NA;
  $("empty").hidden = list.length > 0;
}

function openDetails(code) {
  const c = countries.find((x) => x.code === code);
  if (!c) return;
  const rows = {
    "Capital": c.capital, "Population": num(c.population), "Continent": c.continent, "Region": c.region,
    "Subregion": c.subregion, "Area": c.area === null ? NA : `${num(c.area)} km²`,
    "Languages": c.languages, "Currencies": c.currencies, "Timezones": c.timezones, "Country code": c.code || NA
  };
  const neighbours = c.borders.map((b) => countries.find((x) => x.code === b)).filter(Boolean);
  $("details").innerHTML = `
    <h2 id="modalTitle">${esc(c.name)}</h2>
    <p>${esc(c.official)}</p>
    <img src="${esc(c.flag)}" alt="Flag of ${esc(c.name)}">
    <dl>${Object.entries(rows).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
    <a class="btn map-link" href="${esc(c.maps)}" target="_blank" rel="noopener">Open in Google Maps</a>
    <h3 class="sub">Neighbouring countries</h3>
    <div class="borders">${neighbours.map((n) => `<button class="btn" data-code="${esc(n.code)}">${esc(n.name)}</button>`).join("") || "No land borders listed"}</div>`;
  if (!$("modal").open) $("modal").showModal();
  $("modal").scrollTop = 0;
}

function setContinent(value) {
  continent = value;
  for (const b of $("filters").children) b.setAttribute("aria-pressed", b.textContent === value);
  render();
}

$("filters").innerHTML = CONTINENTS.map((c) => `<button class="btn">${c}</button>`).join("");
$("filters").addEventListener("click", (e) => e.target.matches("button") && setContinent(e.target.textContent));
$("search").addEventListener("input", render);
$("sort").addEventListener("change", render);
$("reset").addEventListener("click", () => {
  $("search").value = "";
  $("sort").value = "az";
  setContinent("All");
});
$("retry").addEventListener("click", load);
$("close").addEventListener("click", () => $("modal").close());
for (const id of ["grid", "details"]) {
  $(id).addEventListener("click", (e) => {
    const target = e.target.closest("[data-code]");
    if (target) openDetails(target.dataset.code);
  });
}
$("modal").addEventListener("click", (e) => e.target === $("modal") && $("modal").close());

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $("theme").textContent = theme === "dark" ? "Light mode" : "Dark mode";
}

let savedTheme = null;
try { savedTheme = localStorage.getItem("theme"); } catch { /* storage blocked */ }
setTheme(savedTheme || (window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
$("theme").addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  setTheme(next);
  try { localStorage.setItem("theme", next); } catch { /* storage blocked */ }
});

setContinent("All");
load();
