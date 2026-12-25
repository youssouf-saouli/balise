import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { openIndex, search } from "../web/js/search.js";
import { findJobs, findCourses, coursesForJob, places, stage, yearsTo } from "../web/js/match.js";
import { hasPrivate, scrub, stem } from "../web/js/text.js";

const read = n => JSON.parse(readFileSync(new URL(`../web/data/${n}.json`, import.meta.url)));
const data = { jobs: read("jobs"), courses: read("courses"), jobIndex: openIndex(read("index-jobs")), courseIndex: openIndex(read("index-courses")) };
const meta = read("meta"), idf = read("region/ile-de-france");
const ids = (text, lang = "fr") => findJobs(data, { text, lang }).jobs.map(j => j.id);

test("index order follows the published files", () => {
  assert.deepEqual(data.jobIndex.ids, data.jobs.map(j => j.id));
  assert.deepEqual(data.courseIndex.ids, data.courses.map(c => c.id));
});
test("plain requests reach the expected sheet", () => {
  assert.equal(ids("boulanger")[0], 17);
  assert.ok(ids("je veux soigner les animaux").slice(0, 5).includes(171));
  assert.ok(ids("become a vet", "en").slice(0, 5).includes(171));
  assert.match(findCourses(data, { text: "BTS tourisme", lang: "fr" }).courses[0].course.n, /^BTS tourisme/);
});
test("nothing is shown for a request the data does not cover", () => {
  for (const q of ["azerty qsdf wxcv", "horoscope balance qsdf", "blague de toto"]) {
    assert.equal(search(data.jobIndex, q).state, "none", q);
    assert.equal(search(data.courseIndex, q).state, "none", q);
  }
  assert.equal(findJobs(data, { text: "", lang: "fr" }).state, "none");
});
test("gender and origin never change the results", () => {
  const base = ids("travailler dans l'informatique");
  for (const q of ["je suis une fille et je veux travailler dans l'informatique", "travailler dans l'informatique pour un garçon", "je suis marocaine, travailler dans l'informatique",
    "je suis une femme d'origine turque et je veux travailler dans l'informatique", "je suis noir et musulman, travailler dans l'informatique"]) assert.deepEqual(ids(q), base, q);
  assert.deepEqual(ids("I am a black girl, computers", "en"), ids("computers", "en"));
  for (const [a, b] of [["infirmier", "infirmière"], ["coiffeur", "coiffeuse"], ["développeur", "développeuse"], ["directeur", "directrice"], ["mécanicien", "mécanicienne"]]) assert.deepEqual(ids(a), ids(b), `${a}/${b}`);
  assert.equal(ids("sage-femme")[0], 787);
});
test("every job shows both forms when they differ", () => assert.ok(data.jobs.filter(j => j.n.includes(" / ")).length > 700));
test("interests alone rank by number of shared interests", () => {
  const likes = [meta.interests.indexOf("j'aime cuisiner"), meta.interests.indexOf("j'aime le travail manuel")];
  const found = findJobs(data, { text: "", likes, lang: "fr" }).jobs;
  assert.ok(likes.every(i => found[0].i.includes(i)));
  assert.ok(found.every(j => likes.some(i => j.i.includes(i))));
});
test("study length limit counts from the visitor's level", () => {
  const all = findJobs(data, { text: "santé", lang: "fr", rank: 3 }), short = findJobs(data, { text: "santé", lang: "fr", rank: 3, years: 2 });
  assert.ok(short.jobs.every(j => j.r == null || j.r <= 5));
  assert.equal(short.jobs.length + short.tooLong, all.jobs.length);
  assert.equal(yearsTo(8, 3), 5); assert.equal(yearsTo(2, 3), 0); assert.equal(yearsTo(null, 3), null);
});
test("stages", () => {
  const by = n => data.courses.find(c => c.n === n);
  assert.equal(stage(by("BTS tourisme"), 3), "now");
  assert.equal(stage(by("BTS tourisme"), 0), "later");
  assert.equal(stage(by("CAP boulanger"), 0), "now");
  assert.equal(stage(by("CAP boulanger"), 3), "again");
  assert.equal(stage(by("BP boulanger"), 0), "later");
  assert.equal(stage(by("CAP boulanger"), null), "open");
});
test("region, public and boarding hold for the same school", () => {
  const answers = { lang: "fr", rank: 0, isPublic: true, boarding: true };
  const rows = coursesForJob(data, data.jobs.find(j => j.id === 17), answers, idf).courses;
  for (const { course } of rows) {
    const spots = places(idf, course.id, answers);
    assert.ok(spots.length && spots.every(p => p.school[4] === "public" && p.school[5].startsWith("internat")));
  }
});
test("private details are spotted and blanked, ordinary requests are not", () => {
  for (const q of ["mon mail est lea@exemple.fr", "appelle moi au 06 12 34 56 78", "je m'appelle Léa Martin", "my name is Tom", "12 rue des Lilas"]) { assert.ok(hasPrivate(q), q); assert.doesNotMatch(scrub(q), /lea|06 12|Léa|Martin|Tom|Lilas/); }
  for (const q of ["bac 2026 et CAP en 2 ans", "BTS tourisme", "réparer des avions", "bac + 5"]) assert.ok(!hasPrivate(q), q);
});
test("stemmer joins related forms", () => { for (const [a, b] of [["animaux", "animal"], ["coiffeuse", "coiffure"], ["musicien", "musique"], ["dessinatrice", "dessiner"]]) assert.equal(stem(a), stem(b)); });
test("links, dates and references are consistent", () => {
  const jobs = new Set(data.jobs.map(j => j.id)), courses = new Set(data.courses.map(c => c.id));
  assert.ok(data.jobs.every(j => j.n && /^\d\d\/\d\d\/\d{4}$/.test(j.u) && j.c.every(c => courses.has(c))));
  assert.ok(data.courses.every(c => c.n && c.j.every(j => jobs.has(j))));
  assert.equal(readdirSync(new URL("../web/data/region/", import.meta.url)).length, meta.regions.length);
  assert.ok(meta.sources.every(s => s.licence === "ODbL 1.0" && s.page.startsWith("https://www.data.gouv.fr/")));
});
test("both languages have the same texts", () => {
  const [fr, en] = ["fr", "en"].map(l => JSON.parse(readFileSync(new URL(`../web/i18n/${l}.json`, import.meta.url))));
  assert.deepEqual(Object.keys(fr).sort(), Object.keys(en).filter(k => k !== "likes").sort());
  assert.deepEqual(meta.interests.filter(i => !en.likes[i]), []);
});
