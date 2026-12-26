// Page logic. The question stays in memory: not in the address, not in storage. Author: Youssouf SAOULI
import { t, like, lang, onLang, startLang, date, num } from "./i18n.js";
import { openIndex } from "./search.js";
import { findJobs, findCourses, coursesForJob, places, yearsTo, jobUrl, courseUrl, schoolUrl } from "./match.js";
import { hasPrivate } from "./text.js";

const $ = id => document.getElementById(id);
const read = async name => { const r = await fetch(`data/${name}.json`); if (!r.ok) throw new Error(name); return r.json(); };
const el = (tag, props = {}, ...kids) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (v !== false && v != null) k.startsWith("on") ? node.addEventListener(k.slice(2), v) : k === "class" ? node.className = v : node.setAttribute(k, v);
  node.append(...kids.flat().filter(k => k != null && k !== ""));
  return node;
};
const link = (href, text) => el("a", { href, target: "_blank", rel: "noopener noreferrer" }, text);

const FIRST = ["j'aime m'occuper d'animaux", "j'aime le travail manuel", "j'aime les nouvelles technologies", "je souhaite prendre soin des autres",
  "j'aime dessiner", "j'aime manier les chiffres", "j'aime le sport, l'activité physique", "je souhaite protéger la planète"];
const state = { meta: null, data: null, loading: null, regions: {}, likes: new Set(), allLikes: false, view: null, job: null, shown: 8, showCourses: 10, ai: false, wording: null, asked: 0 };

function sign(job, rank, props) {
  const years = yearsTo(job.r, rank);
  const [big, small] = job.r == null ? [t("sign.unknown"), ""] : !years ? [job.l.replace(" ou équivalent", "").replace("3E", "3e"), t("sign.min")]
    : [years === 1 ? t("sign.year") : t("sign.years", { n: years }), t("sign.study")];
  return el("button", { type: "button", class: "sign", ...props }, el("span", { class: "to", lang: "fr" }, job.n), el("span", { class: "time" }, big, small && el("small", {}, small)));
}

function drawForm() {
  document.title = t("title");
  const labels = state.meta.interests, box = $("likes"), order = [...FIRST, ...labels.filter(l => !FIRST.includes(l))];
  box.replaceChildren(...order.filter(l => state.allLikes || FIRST.includes(l) || state.likes.has(labels.indexOf(l))).map(label => {
    const id = labels.indexOf(label);
    const input = el("input", { type: "checkbox", onchange: e => { e.target.checked ? state.likes.add(id) : state.likes.delete(id); } });
    input.checked = state.likes.has(id);
    const text = like(label);
    return el("label", { class: "like" }, input, el("span", {}, text[0].toUpperCase() + text.slice(1)));
  }));
  $("more-likes").textContent = state.allLikes ? t("ask.less") : t("ask.more", { n: labels.length });
  $("more-likes").setAttribute("aria-expanded", String(state.allLikes));
  const fill = (select, options) => { const old = select.value; select.replaceChildren(...options.map(([v, text]) => el("option", { value: v }, text))); select.value = old; if (select.selectedIndex < 0) select.selectedIndex = 0; };
  fill($("level"), [["", t("level.any")], ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map(n => [n, t(`level.${n}`)])]);
  fill($("region"), [["", t("region.any")], ...state.meta.regions.map(([id, name]) => [id, name.replace("Ile-", "Île-")])]);
  fill($("years"), [["", $("level").value === "" ? t("years.need") : t("years.any")], ...[2, 3, 5].map(n => [n, t(`years.${n}`)])]);
  $("years").disabled = $("level").value === "";
  if ($("years").disabled) $("years").value = "";
  $("credit").innerHTML = t("foot.credit", { d: date(state.meta.updated) });
  if (!$("q-warn").hidden) $("q-warn").textContent = t($("q-warn").dataset.key);
}

const drawExamples = () => $("examples").replaceChildren(el("p", {}, t("examples")), ...state.meta.examples.map(job =>
  sign(job, 3, { onclick: () => { $("q").value = job.n.split(" / ")[0]; if ($("level").value === "") { $("level").value = "3"; drawForm(); } submit(); } })));

function warn(key) {
  $("q-warn").hidden = !key;
  $("q-warn").dataset.key = key || "";
  $("q-warn").textContent = key ? t(key) : "";
}

function load() {
  state.loading ??= Promise.all(["jobs", "courses", "index-jobs", "index-courses"].map(read)).then(([jobs, courses, a, b]) => {
    state.data = { jobs, courses, jobIndex: openIndex(a), courseIndex: openIndex(b) };
  }).catch(error => { state.loading = null; throw error; });
  return state.loading;
}

async function submit(focus = true) {
  const text = $("q").value.trim(), value = id => $(id).value === "" ? null : Number($(id).value);
  if (hasPrivate(text)) { warn("ask.warn"); return $("q").focus(); }
  if (!text && !state.likes.size) { warn("ask.empty"); return $("q").focus(); }
  warn(null);
  const turn = ++state.asked;
  const answers = { text, lang: lang(), likes: [...state.likes], rank: value("level"), years: value("years"), region: $("region").value, isPublic: $("public").checked, boarding: $("boarding").checked };
  $("results").hidden = false;
  if (!state.data) { clear(); $("notice").replaceChildren(el("p", { class: "wait" }, t("loading"))); $("status").textContent = t("loading"); }
  try {
    await load();
    if (answers.region) state.regions[answers.region] ??= await read(`region/${answers.region}`);
  } catch {
    if (turn !== state.asked) return;
    clear();
    return $("notice").replaceChildren(el("div", { class: "notice", role: "alert" }, el("p", {}, t("error.load")), el("button", { type: "button", class: "btn", onclick: () => submit() }, t("retry"))));
  }
  if (turn !== state.asked) return;
  const region = state.regions[answers.region] || null;
  state.view = { answers, region, jobs: findJobs(state.data, answers), courses: findCourses(state.data, answers, region) };
  state.job = state.view.jobs.jobs[0] || null;
  state.shown = 8; state.showCourses = 10; state.wording = null;
  draw();
  $("status").textContent = t("status", { a: state.view.jobs.jobs.length, b: state.view.courses.courses.length });
  if (focus) $("results").scrollIntoView();
}

const clear = () => ["notice", "wording", "jobs", "path", "courses"].forEach(id => $(id).replaceChildren());

function draw() {
  if (!state.view) return;
  clear();
  $("path").hidden = !state.job;
  const { jobs, courses } = state.view, states = [jobs.state, courses.state];
  const best = states.includes("match") ? "match" : states.includes("loose") ? "loose" : "none";
  const unknown = jobs.unknown.filter(w => courses.unknown.includes(w)), missing = unknown.length ? el("p", {}, t("unknown", { w: unknown.join(", ") })) : null;
  if (best === "none") {
    return $("notice").append(el("div", { class: "notice" }, el("h2", {}, t("none.title")), el("p", {}, t("none.text")), el("ul", {}, t("none.tips").map(x => el("li", {}, x))), missing));
  }
  if (best === "loose") $("notice").append(el("div", { class: "notice" }, el("h2", {}, t("loose.title")), el("p", {}, t("loose.text")), missing));
  drawWording(); drawJobs(); drawPath(); drawCourses();
}

function drawJobs() {
  const { jobs, tooLong } = state.view.jobs, { rank } = state.view.answers, box = $("jobs");
  if (!jobs.length) {
    box.replaceChildren(tooLong ? el("div", { class: "notice" }, el("h2", {}, t("limits.title")), el("p", {}, t("limits.text", { n: tooLong }))) : el("p", {}, t("jobs.none")));
    return;
  }
  const shown = Math.min(state.shown, jobs.length);
  box.replaceChildren(el("h2", {}, t("jobs.title")),
    el("p", { class: "sub" }, `${shown < jobs.length ? t("jobs.sub", { a: shown, b: jobs.length }) : t("jobs.subAll", { b: jobs.length })} ${tooLong ? t("jobs.hidden", { n: tooLong }) : ""}`),
    el("ol", {}, jobs.slice(0, shown).map(job => el("li", {}, sign(job, rank, { id: `job-${job.id}`, "aria-current": job === state.job && "true", onclick: () => choose(job) })))),
    shown < jobs.length ? el("button", { type: "button", class: "btn", onclick: () => { state.shown += 8; drawJobs(); $(`job-${jobs[shown].id}`).focus(); } }, t("jobs.more")) : "");
}

function choose(job) {
  state.job = job;
  document.querySelectorAll("#jobs .sign").forEach(s => s.id === `job-${job.id}` ? s.setAttribute("aria-current", "true") : s.removeAttribute("aria-current"));
  drawPath();
  if (matchMedia("(max-width: 900px)").matches) { $("path").scrollIntoView(); $("path").focus({ preventScroll: true }); }
  else if ($("path").getBoundingClientRect().top < 0) $("path").scrollIntoView();
}

const cite = (url, name, updated) => { const [before, after] = t("path.src", { a: "\u0000", d: date(updated) }).split("\u0000"); return el("p", { class: "src" }, before, link(url, name), after); };

function courseRow({ course, score, wide }, heading, required = false) {
  const { answers } = state.view, region = wide ? null : state.view.region, regionName = $("region").selectedOptions[0]?.textContent;
  const spots = region ? places(region, course.id, answers) : null, count = spots ? new Set(spots.map(p => p.school[0])).size : course.p;
  const where = !course.p ? t("course.noplace") : spots ? t(count === 1 ? "course.placeIn" : "course.placesIn", { n: num(count), r: regionName }) : t(count === 1 ? "course.place" : "course.places", { n: num(count) });
  const facts = [course.y, course.l && t("exit", { l: course.l }), required && score ? t("course.required") : ""].filter(Boolean).join(", ");
  return el("div", { class: "course" },
    el(heading, { class: "name", lang: "fr" }, course.n),
    el("p", {}, facts),
    spots?.length ? el("details", {}, el("summary", {}, where), el("ul", { class: "schools", lang: "fr" }, spots.slice(0, 40).map(({ school, cost, updated }) => el("li", {},
      link(schoolUrl(school[0]), school[1]), `, ${school[2]} (${school[3]}), ${school[4]}`, school[5].startsWith("internat") ? `, ${school[5]}` : "", cost ? `. ${t("school.cost", { c: cost })}` : "")),
      spots.length > 40 ? el("li", {}, "…") : "")) : el("p", {}, where),
    el("p", { class: "src" }, link(courseUrl(course.id), t("course.src", { d: date(course.u) }))));
}

function stages(list, heading, sub, required) {
  const { rank } = state.view.answers;
  return ["now", "open", "later", "again"].flatMap(name => {
    const rows = list.filter(x => x.stage === name);
    if (!rows.length) return [];
    const box = el("div"), LIMIT = 6;
    const show = n => { box.replaceChildren(...rows.slice(0, n).map(r => courseRow(r, sub, required))); if (n < rows.length) box.append(el("button", { type: "button", class: "btn", onclick: () => { show(n + 12); box.children[n]?.querySelector("summary,a")?.focus(); } }, t("course.more"))); };
    show(LIMIT);
    const note = name === "open" ? (rank == null ? t("stage.openAny") : "") : t(`stage.${name}.sub`);
    return [el(heading, { class: "stage" }, `${t(`stage.${name}`)} (${rows.length})`), note && el("p", { class: "sub" }, note), box];
  });
}

function drawPath() {
  const job = state.job;
  if (!job) return;
  const { answers, region } = state.view, found = coursesForJob(state.data, job, answers, region), total = found.courses.length + found.hidden;
  $("path").replaceChildren(
    el("button", { type: "button", class: "btn back", onclick: () => { const s = $(`job-${job.id}`); s?.scrollIntoView({ block: "center" }); s?.focus({ preventScroll: true }); } }, t("path.back")),
    el("h2", { lang: "fr" }, job.n),
    el("p", { class: "quote", lang: "fr" }, `« ${job.t} »`),
    el("dl", { class: "facts" }, el("dt", {}, t("path.level")), el("dd", { lang: "fr" }, job.l || t("path.unknown")),
      job.i.length ? [el("dt", {}, t("path.likes")), el("dd", {}, job.i.map(i => like(state.meta.interests[i])).join(" ; "))] : []),
    cite(jobUrl(job.id), t("path.sheet"), job.u),
    el("p", { class: "note" }, t("src.moved")),
    ...(total === 0 ? [el("p", { class: "stage" }, t("path.nocourse"))] : !found.courses.length ? [el("h3", { class: "stage" }, t("path.courses")), el("p", {}, t("path.nofit")), ...stages(coursesForJob(state.data, job, { ...answers, years: null, isPublic: false, boarding: false }, null).courses.map(x => ({ ...x, wide: true })), "h3", "h4", true)]
      : [...stages(found.courses, "h3", "h4", true), found.hidden ? el("p", { class: "sub" }, t("courses.hidden", { n: found.hidden })) : ""]));
}

function drawCourses() {
  const { courses, hidden, state: how } = state.view.courses;
  if (how === "none" || (how === "loose" && state.view.jobs.state === "match")) return;
  $("courses").replaceChildren(el("h2", {}, t("courses.title")));
  if (!courses.length) return $("courses").append(el("p", { class: "sub" }, t("courses.none")));
  $("courses").append(el("p", { class: "sub" }, [state.view.region ? "" : t("course.pick"), hidden ? t("courses.hidden", { n: hidden }) : ""].filter(Boolean).join(" ")),
    el("p", { class: "note" }, t("src.moved")),
    el("div", { class: "list" }, courses.slice(0, state.showCourses).map(x => courseRow(x, "h3"))),
    courses.length > state.showCourses ? el("button", { type: "button", class: "btn", onclick: () => { const n = state.showCourses; state.showCourses += 10; drawCourses(); $("courses").querySelectorAll(".course")[n]?.querySelector("summary,a")?.focus(); } }, t("course.more")) : "");
}

// Optional AI wording: nothing leaves the browser unless this button is pressed.
const sources = () => [...state.view.jobs.jobs.slice(0, 5).map(j => ({ kind: "jobs", id: j.id, name: j.n, url: jobUrl(j.id) })), ...state.view.courses.courses.slice(0, 6).map(({ course: c }) => ({ kind: "courses", id: c.id, name: c.n, url: courseUrl(c.id) }))];
function drawWording() {
  if (!state.ai || !sources().length) return;
  const w = state.wording, box = el("div", { class: "wording", "aria-live": "polite" });
  if (!w) box.append(el("button", { type: "button", class: "btn", onclick: askAi }, t("ai.btn")), el("p", { class: "note" }, t("ai.note")));
  else if (w.wait || !w.answer) box.append(el("p", {}, t(w.wait ? "ai.wait" : w.reason === "limit" ? "ai.limit" : "ai.off")));
  else box.append(el("h2", {}, t("ai.title")), el("ul", {}, w.answer.split("\n").map(line => el("li", {}, line.replace(/^[-*•]\s*/, "").replace(/\*\*/g, "").split(/(\[\d+\])/).map(part => {
    const n = /^\[(\d+)\]$/.exec(part)?.[1], s = n && w.sources[n - 1];
    return s ? el("a", { href: s.url, target: "_blank", rel: "noopener noreferrer", "aria-label": `[${n}] ${s.name}`, title: s.name }, part) : part;
  })))), el("p", { class: "note" }, t("ai.check")));
  $("wording").replaceChildren(box);
}
// GitHub Pages cannot run a server: there, the wording comes from the same code on Vercel.
const AI = location.hostname.endsWith("github.io") ? "https://balise-ai.vercel.app/api/ask" : "api/ask";
async function askAi() {
  const list = sources(), view = state.view, ids = kind => list.filter(s => s.kind === kind).map(s => s.id);
  state.wording = { wait: true }; drawWording();
  let result = { reason: "error" };
  try { result = await (await fetch(AI, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: view.answers.text, lang: lang(), jobs: ids("jobs"), courses: ids("courses") }) })).json(); } catch { /* keeps the plain results */ }
  if (state.view !== view) return;
  state.wording = { ...result, sources: list }; drawWording();
}

$("ask").addEventListener("submit", e => { e.preventDefault(); submit(); });
$("ask").addEventListener("focusin", () => load().catch(() => {}), { once: true });
$("q").addEventListener("input", () => warn(hasPrivate($("q").value) ? "ask.warn" : null));
$("more-likes").addEventListener("click", () => { state.allLikes = !state.allLikes; drawForm(); });
$("level").addEventListener("change", drawForm);
["level", "region", "years", "public", "boarding"].forEach(id => $(id).addEventListener("change", () => { if (state.view) submit(false); }));

state.meta = await read("meta");
onLang(() => { drawForm(); drawExamples(); if (state.view) submit(false); });
await startLang();
fetch(AI).then(r => r.ok ? r.json() : null).then(r => { if (r?.ai) { state.ai = true; if (state.view) drawWording(); } }).catch(() => {});
