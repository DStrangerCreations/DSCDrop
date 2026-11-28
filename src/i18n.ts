// UI strings in Dutch and English. Elements opt in with data-i18n="key";
// the first visit follows the browser language, after that the visitor's choice.

export type Lang = "nl" | "en";

const nl = {
  tagline: "Stuur bestanden en tekst tussen je telefoon en je pc. Rechtstreeks van apparaat naar apparaat: er komt niets op een server.",
  scan: "Scan met je telefoon",
  wachten: "Wachten op je telefoon…",
  maken: "Code maken…",
  nieuweCode: "Nieuwe code",
  kopieer: "Kopieer link",
  gekopieerd: "Gekopieerd ✓",
  stappenTitel: "Zo werkt het",
  stap1: "Open DSC Drop op je pc.",
  stap2: "Scan de QR-code met de camera van je telefoon.",
  stap3: "Sleep of kies bestanden op het ene apparaat – ze verschijnen op het andere.",
  privacy: "Bestanden gaan versleuteld en rechtstreeks tussen je apparaten. De verbindingsgegevens zijn ook versleuteld; de sleutel staat alleen in de QR-code.",
  verbinden: "Verbinden…",
  verbindenUitleg: "Even geduld, de apparaten zoeken elkaar.",
  verbondenMet: "Verbonden met",
  verbreken: "Verbreken",
  kies: "Sleep bestanden hierheen of tik om te kiezen",
  kiesKlein: "Foto's, video's, documenten – alles mag (max 2 GB per bestand).",
  tekstPh: "Typ tekst of plak een link…",
  stuur: "Stuur",
  overdrachten: "Overdrachten",
  leeg: "Nog niets verstuurd of ontvangen.",
  opslaan: "Opslaan",
  annuleren: "Annuleren",
  verzonden: "Verzonden",
  ontvangenOk: "Ontvangen",
  gestopt: "Gestopt",
  jij: "Jij",
  kopieerTekst: "Kopieer",
  foutTitel: "Dat lukte niet",
  opnieuw: "Opnieuw beginnen",
  "fout.verlopen": "Deze code is verlopen of al gebruikt. Maak op je pc een nieuwe code.",
  "fout.ongeldig": "Deze link is ongeldig of beschadigd.",
  "fout.verbinding": "De apparaten konden elkaar niet bereiken. Zitten ze op hetzelfde wifi-netwerk? Sommige bedrijfs- of schoolnetwerken blokkeren directe verbindingen.",
  "fout.server": "Kon de verbinding niet opzetten. Controleer je internet en probeer het opnieuw.",
  "fout.verbroken": "De verbinding is verbroken.",
  verlopen: "Deze code is verlopen.",
  theme: "Licht of donker",
  bron: "broncode op GitHub",
};

const en: Record<keyof typeof nl, string> = {
  tagline: "Send files and text between your phone and your PC. Straight from device to device: nothing is stored on a server.",
  scan: "Scan with your phone",
  wachten: "Waiting for your phone…",
  maken: "Creating code…",
  nieuweCode: "New code",
  kopieer: "Copy link",
  gekopieerd: "Copied ✓",
  stappenTitel: "How it works",
  stap1: "Open DSC Drop on your PC.",
  stap2: "Scan the QR code with your phone's camera.",
  stap3: "Drop or pick files on one device – they appear on the other.",
  privacy: "Files travel encrypted and directly between your devices. The connection details are encrypted too; the key only exists in the QR code.",
  verbinden: "Connecting…",
  verbindenUitleg: "Hang on, the devices are finding each other.",
  verbondenMet: "Connected to",
  verbreken: "Disconnect",
  kies: "Drop files here or tap to choose",
  kiesKlein: "Photos, videos, documents – anything goes (max 2 GB per file).",
  tekstPh: "Type text or paste a link…",
  stuur: "Send",
  overdrachten: "Transfers",
  leeg: "Nothing sent or received yet.",
  opslaan: "Save",
  annuleren: "Cancel",
  verzonden: "Sent",
  ontvangenOk: "Received",
  gestopt: "Stopped",
  jij: "You",
  kopieerTekst: "Copy",
  foutTitel: "That didn't work",
  opnieuw: "Start over",
  "fout.verlopen": "This code has expired or was already used. Create a new code on your PC.",
  "fout.ongeldig": "This link is invalid or damaged.",
  "fout.verbinding": "The devices couldn't reach each other. Are they on the same Wi-Fi network? Some company or school networks block direct connections.",
  "fout.server": "Couldn't set up the connection. Check your internet and try again.",
  "fout.verbroken": "The connection was closed.",
  verlopen: "This code has expired.",
  theme: "Light or dark",
  bron: "source code on GitHub",
};

export type Key = keyof typeof nl;
const TEKSTEN: Record<Lang, Record<Key, string>> = { nl, en };
const STORE = "dscdrop.lang";

let lang: Lang = "nl";

export function initLang() {
  let opgeslagen: string | null = null;
  try { opgeslagen = localStorage.getItem(STORE); } catch { /* storage blocked */ }
  lang = opgeslagen === "nl" || opgeslagen === "en" ? opgeslagen
    : navigator.languages?.some((l) => l.toLowerCase().startsWith("nl")) ? "nl" : "en";
}

export const getLang = () => lang;
export function setLang(l: Lang) {
  lang = l;
  try { localStorage.setItem(STORE, l); } catch { /* storage blocked */ }
}

export const t = (k: Key) => TEKSTEN[lang][k];

/** Fills every [data-i18n] (text), [data-i18n-ph] (placeholder) and [data-i18n-title] (title + aria-label). */
export function applyI18n() {
  document.documentElement.lang = lang;
  document.querySelectorAll<HTMLElement>("[data-i18n]").forEach((el) => { el.textContent = t(el.dataset.i18n as Key); });
  document.querySelectorAll<HTMLInputElement>("[data-i18n-ph]").forEach((el) => { el.placeholder = t(el.dataset.i18nPh as Key); });
  document.querySelectorAll<HTMLElement>("[data-i18n-title]").forEach((el) => {
    el.title = t(el.dataset.i18nTitle as Key);
    el.setAttribute("aria-label", el.title);
  });
}
