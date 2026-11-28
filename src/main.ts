import "./style.css";
import QRCode from "qrcode";
import { applyI18n, getLang, initLang, setLang, t, type Key, type Lang } from "./i18n";
import { importeerSleutel, leesUitnodiging, nieuweSleutel, ontsleutel, randomId, uitnodigingLink, versleutel } from "./crypto";
import { leesAanbod, maakKamer, stuurAntwoord, verwijderKamer, wachtOpAntwoord } from "./signaling";
import { Verbinding, type Gebeurtenissen, type Inkomend } from "./peer";
import { haalIceServers } from "./ice";
import { apparaatNaam, deelTekst, formatBytes, MAX_BESTAND } from "./protocol";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const SCHERMEN = ["start", "verbinden", "verbonden", "fout"] as const;
type Scherm = (typeof SCHERMEN)[number];

const CODE_GELDIG_MS = 10 * 60 * 1000;
const VERBIND_TIMEOUT_MS = 25_000;

let verbinding: Verbinding | null = null;
let opruimen: (() => void)[] = [];
let actief = 0;           // transfers in progress (warn before leaving)
const urls: string[] = []; // object URLs to free on reset

function toon(s: Scherm) {
  for (const naam of SCHERMEN) $(`scherm-${naam}`).hidden = naam !== s;
}

function fout(k: Key) {
  ruimOp();
  $("fout-tekst").textContent = t(k);
  toon("fout");
}

function ruimOp() {
  opruimen.forEach((f) => f());
  opruimen = [];
  verbinding?.sluit();
  verbinding = null;
  actief = 0;
}

/* ================================================================ host (PC) */

async function startHost() {
  ruimOp();
  toon("start");
  const status = $("start-status");
  status.textContent = t("maken");
  $("qr").classList.remove("verlopen");
  $("qr").replaceChildren();
  try {
    const [sleutel, ice] = await Promise.all([nieuweSleutel(), haalIceServers()]);
    const kamer = randomId();
    const { v, aanbod } = await Verbinding.host(gebeurtenissen(), ice);
    verbinding = v;
    await metTimeout(maakKamer(kamer, await versleutel(sleutel.key, aanbod)));
    opruimen.push(() => void verwijderKamer(kamer));

    const link = uitnodigingLink(location.origin, kamer, sleutel.raw);
    $<HTMLInputElement>("link").value = link;
    $("qr").innerHTML = await QRCode.toString(link, { type: "svg", errorCorrectionLevel: "M", margin: 1, color: { dark: "#10121c", light: "#ffffff" } });
    status.textContent = t("wachten");

    const stop = wachtOpAntwoord(kamer, async (versleuteld) => {
      try {
        await v.neemAntwoord(await ontsleutel(sleutel.key, versleuteld));
        const t1 = setTimeout(() => { if (!isOpen()) fout("fout.verbinding"); }, VERBIND_TIMEOUT_MS);
        opruimen.push(() => clearTimeout(t1));
      } catch { fout("fout.ongeldig"); }
    }, () => fout("fout.server"));
    opruimen.push(stop);

    const t2 = setTimeout(() => {
      if (isOpen()) return;
      $("qr").classList.add("verlopen");
      status.textContent = t("verlopen");
      void verwijderKamer(kamer);
    }, CODE_GELDIG_MS);
    opruimen.push(() => clearTimeout(t2));
  } catch (e) {
    console.error(e);
    fout("fout.server");
  }
}

/* ================================================================ guest (phone) */

async function startGast(kamer: string, raw: string) {
  // The key must not linger in the address bar or the browser history
  history.replaceState(null, "", location.pathname);
  toon("verbinden");
  try {
    const ice = haalIceServers(); // in parallel with reading the room; never rejects
    const key = await importeerSleutel(raw);
    const versleuteld = await metTimeout(leesAanbod(kamer));
    if (!versleuteld) return fout("fout.verlopen");
    let aanbod: string;
    try { aanbod = await ontsleutel(key, versleuteld); } catch { return fout("fout.ongeldig"); }
    const { v, antwoord } = await Verbinding.gast(aanbod, gebeurtenissen(), await ice);
    verbinding = v;
    await metTimeout(stuurAntwoord(kamer, await versleutel(key, antwoord)));
    const t1 = setTimeout(() => { if (!isOpen()) fout("fout.verbinding"); }, VERBIND_TIMEOUT_MS);
    opruimen.push(() => clearTimeout(t1));
  } catch (e) {
    console.error(e);
    fout("fout.server");
  }
}

const isOpen = () => !$("scherm-verbonden").hidden;

/** Firestore keeps retrying while offline; give up after a while with a clear message instead of a spinner. */
function metTimeout<T>(p: Promise<T>, ms = 15_000): Promise<T> {
  return Promise.race([p, new Promise<never>((_, nee) => setTimeout(() => nee(new Error("timeout")), ms))]);
}

/* ================================================================ transfers */

function gebeurtenissen(): Gebeurtenissen {
  return {
    open() {
      opruimen.forEach((f) => f()); // stop timers and remove the Firestore room: no longer needed
      opruimen = [];
      $("apparaat").textContent = "…";
      $("lijst").replaceChildren();
      $("leeg").hidden = false;
      toon("verbonden");
      verbinding?.hoi(apparaatNaam(navigator.userAgent));
    },
    dicht() { if (isOpen()) fout("fout.verbroken"); },
    hoi(apparaat) { $("apparaat").textContent = apparaat || "?"; },
    tekst(tekst) { tekstItem(tekst, false); },
    ontvangstStart(b) { actief++; bestandItem(b.id, b.naam, b.grootte, false); },
    ontvangstVoortgang(b) { voortgang(b.id, b.ontvangen, b.grootte); },
    ontvangen(b, blob) { actief--; klaarOntvangen(b, blob); },
    verzendVoortgang(id, n) { const it = item(id); if (it) voortgang(id, n, Number(it.dataset.grootte)); },
    verzonden(id) { actief--; markeer(id, t("verzonden")); },
    gestopt(id) { if (item(id)?.dataset.klaar !== "1") actief = Math.max(0, actief - 1); markeer(id, t("gestopt")); },
  };
}

const item = (id: string) => document.querySelector<HTMLLIElement>(`.item[data-id="${CSS.escape(id)}"]`);

function nieuwItem(klasse: string): HTMLLIElement {
  $("leeg").hidden = true;
  const li = document.createElement("li");
  li.className = `item ${klasse}`;
  $("lijst").prepend(li);
  return li;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, klasse = "", tekst = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (tekst) e.textContent = tekst; // always textContent: received names and text are never HTML
  return e;
}

function bestandItem(id: string, naam: string, grootte: number, uit: boolean) {
  const li = nieuwItem(uit ? "uit" : "in");
  li.dataset.id = id;
  li.dataset.grootte = String(grootte);
  li.dataset.start = String(performance.now());
  const acties = el("div", "acties");
  const stop = el("button", "btn", t("annuleren"));
  stop.type = "button";
  stop.onclick = () => verbinding?.annuleer(id);
  acties.append(stop);
  const balk = el("div", "balkje");
  balk.append(el("i"));
  li.append(el("span", "pijl", uit ? "↑" : "↓"), el("span", "naam", naam), acties, el("span", "meta", formatBytes(grootte, getLang())), balk);
}

function voortgang(id: string, n: number, grootte: number) {
  const li = item(id);
  if (!li) return;
  (li.querySelector(".balkje i") as HTMLElement).style.width = `${grootte ? (n / grootte) * 100 : 100}%`;
  const sec = (performance.now() - Number(li.dataset.start)) / 1000;
  const snelheid = sec > 0.3 ? ` · ${formatBytes(n / sec, getLang())}/s` : "";
  li.querySelector(".meta")!.textContent = `${formatBytes(n, getLang())} / ${formatBytes(grootte, getLang())}${snelheid}`;
}

function markeer(id: string, tekst: string) {
  const li = item(id);
  if (!li) return;
  li.dataset.klaar = "1";
  li.querySelector(".acties")!.replaceChildren();
  li.querySelector(".balkje")?.remove();
  li.querySelector(".meta")!.textContent = `${formatBytes(Number(li.dataset.grootte), getLang())} · ${tekst}`;
}

function klaarOntvangen(b: Inkomend, blob: Blob) {
  markeer(b.id, t("ontvangenOk"));
  const li = item(b.id);
  if (!li) return;
  const url = URL.createObjectURL(blob);
  urls.push(url);
  // Offered as a download only – received files are never opened automatically
  const a = el("a", "btn primary", t("opslaan"));
  a.href = url;
  a.download = b.naam;
  li.querySelector(".acties")!.append(a);
  // Preview for raster images (no SVG: an image file can't run scripts, but keep it simple and safe)
  if (/^image\/(png|jpe?g|gif|webp|avif|bmp)$/.test(blob.type)) {
    const img = el("img", "voorbeeld");
    img.src = url;
    img.alt = b.naam;
    li.append(img);
  }
}

function tekstItem(tekst: string, uit: boolean) {
  const li = nieuwItem(`tekst ${uit ? "uit" : "in"}`);
  const bericht = el("div", "bericht");
  // Links inside the text become clickable (http/https only); everything else stays plain text
  for (const deel of deelTekst(tekst)) {
    if (!deel.link) { bericht.append(deel.tekst); continue; }
    const a = el("a", "", deel.tekst);
    a.href = deel.tekst;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    bericht.append(a);
  }
  const acties = el("div", "acties");
  const kopieer = el("button", "btn", t("kopieerTekst"));
  kopieer.type = "button";
  kopieer.onclick = async () => {
    try { await navigator.clipboard.writeText(tekst); kopieer.textContent = t("gekopieerd"); } catch { /* not allowed */ }
  };
  acties.append(kopieer);
  li.append(el("span", "pijl", uit ? "↑" : "↓"), bericht, acties);
  if (uit) li.append(el("span", "meta", t("jij")));
}

function stuurBestanden(lijst: FileList | File[] | null) {
  if (!verbinding || !lijst?.length) return;
  const bestanden = [...lijst].filter((f) => f.size <= MAX_BESTAND);
  for (const { id, bestand } of verbinding.stuurBestanden(bestanden)) {
    actief++;
    bestandItem(id, bestand.name, bestand.size, true);
  }
}

/* ================================================================ wiring */

function koppelUi() {
  $("kopieer").onclick = async () => {
    try { await navigator.clipboard.writeText($<HTMLInputElement>("link").value); $("kopieer").textContent = t("gekopieerd"); setTimeout(applyI18n, 1500); } catch { $<HTMLInputElement>("link").select(); }
  };
  $("nieuwe-code").onclick = () => void startHost();
  $("verbreek").onclick = () => { ruimOp(); void startHost(); };
  $("opnieuw").onclick = () => void startHost();

  const invoer = $<HTMLInputElement>("bestanden");
  invoer.onchange = () => { stuurBestanden(invoer.files); invoer.value = ""; };
  const zone = $("dropzone");
  // Drag & drop anywhere on the page while connected
  addEventListener("dragover", (e) => { if (!isOpen()) return; e.preventDefault(); zone.classList.add("sleep"); });
  addEventListener("dragleave", (e) => { if (!e.relatedTarget) zone.classList.remove("sleep"); });
  addEventListener("drop", (e) => {
    if (!isOpen()) return;
    e.preventDefault();
    zone.classList.remove("sleep");
    stuurBestanden(e.dataTransfer?.files ?? null);
  });
  // Pasting a file or text while connected sends it too
  addEventListener("paste", (e) => {
    if (!isOpen() || (e.target as HTMLElement)?.id === "tekst") return;
    const files = e.clipboardData?.files;
    if (files?.length) stuurBestanden(files);
  });

  $("tekst-form").onsubmit = (e) => {
    e.preventDefault();
    const veld = $<HTMLTextAreaElement>("tekst");
    const tekst = veld.value.trim();
    if (!tekst || !verbinding) return;
    verbinding.stuurTekst(tekst);
    tekstItem(tekst, true);
    veld.value = "";
  };
  $("tekst").onkeydown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $<HTMLFormElement>("tekst-form").requestSubmit(); }
  };

  addEventListener("beforeunload", (e) => { if (actief > 0) e.preventDefault(); });
  addEventListener("pagehide", () => { ruimOp(); urls.forEach((u) => URL.revokeObjectURL(u)); });
}

function koppelTaalEnThema() {
  const root = document.documentElement;
  const syncLang = () => document.querySelectorAll<HTMLButtonElement>("#lang button")
    .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === getLang())));
  document.querySelectorAll<HTMLButtonElement>("#lang button").forEach((b) => {
    b.onclick = () => { setLang(b.dataset.lang as Lang); applyI18n(); syncLang(); };
  });
  syncLang();
  let thema: string | null = null;
  try { thema = localStorage.getItem("dscdrop.theme"); } catch { /* storage blocked */ }
  if (thema) root.dataset.theme = thema;
  $("theme").onclick = () => {
    const donker = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    root.dataset.theme = donker ? "light" : "dark";
    try { localStorage.setItem("dscdrop.theme", root.dataset.theme); } catch { /* storage blocked */ }
  };
}

initLang();
applyI18n();
koppelTaalEnThema();
koppelUi();

/** Reads an invite from the address bar: on load, and when a new link is opened in an already open tab. */
function volgUitnodiging(): boolean {
  const uitnodiging = leesUitnodiging(location.hash);
  if (uitnodiging) { ruimOp(); void startGast(uitnodiging.kamer, uitnodiging.sleutel); return true; }
  if (location.hash) { history.replaceState(null, "", location.pathname); fout("fout.ongeldig"); return true; }
  return false;
}
addEventListener("hashchange", () => void volgUitnodiging());
if (!volgUitnodiging()) void startHost();
