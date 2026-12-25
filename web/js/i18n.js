// Language of the page. Only the chosen language is kept in the browser. Author: Youssouf SAOULI
const cache = {};
let current = "fr", listeners = [];
export const lang = () => current;
export const t = (key, vars = {}) => {
  const text = cache[current]?.[key] ?? key;
  return typeof text === "string" ? text.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "") : text;
};
export const like = label => cache.en && current === "en" ? cache.en.likes[label] || label : label;
export const onLang = f => listeners.push(f);
export const date = value => { // "24/09/2026" or "2026-12-01"
  const [y, m, d] = value.includes("/") ? value.split("/").reverse() : value.split("-");
  return y ? new Date(Date.UTC(+y, m - 1, +d)).toLocaleDateString(current === "fr" ? "fr-FR" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : t("path.unknown");
};
export const num = n => n.toLocaleString(current === "fr" ? "fr-FR" : "en-GB");

export async function setLang(next) {
  cache[next] ??= await (await fetch(`i18n/${next}.json`)).json();
  current = next;
  document.documentElement.lang = next;
  try { localStorage.setItem("lang", next); } catch { /* private mode */ }
  document.querySelectorAll("[data-lang]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.lang === next)));
  // The translation files are ours: data-html marks the few that hold a link.
  document.querySelectorAll("[data-i18n]").forEach(e => { "html" in e.dataset ? e.innerHTML = t(e.dataset.i18n) : e.textContent = t(e.dataset.i18n); });
  document.querySelectorAll("[data-i18n-attr]").forEach(e => e.dataset.i18nAttr.split(",").forEach(p => { const [a, k] = p.split(":"); e.setAttribute(a, t(k)); }));
  listeners.forEach(f => f());
}
export function startLang() {
  document.querySelectorAll("[data-lang]").forEach(b => b.addEventListener("click", () => setLang(b.dataset.lang)));
  let saved;
  try { saved = new URLSearchParams(location.search).get("lang") || localStorage.getItem("lang"); } catch { /* private mode */ }
  return setLang(saved === "en" || saved === "fr" ? saved : (navigator.language || "fr").startsWith("fr") ? "fr" : "en");
}
