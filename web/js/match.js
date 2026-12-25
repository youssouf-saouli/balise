// Turns a visitor's answers into jobs and courses. Pure functions, no page code. Author: Youssouf SAOULI
import { search } from "./search.js";

export const PUBLIC = 1, BOARDING = 2;

// Years of study between the visitor's level and a target level. null when ONISEP gives no comparable level.
export const yearsTo = (target, rank) => target == null || rank == null ? null : Math.max(0, target - rank);

const fits = (target, answers) => {
  if (answers.years == null || answers.rank == null) return true;
  const years = yearsTo(target, answers.rank);
  return years == null || years <= answers.years;
};

export function findJobs(data, answers) {
  const likes = new Set(answers.likes || []), shared = job => job.i.filter(i => likes.has(i)).length;
  const found = answers.text ? search(data.jobIndex, answers.text, answers.lang) : { state: "none", hits: [], unknown: [] };
  let list;
  if (found.hits.length) list = found.hits.map(h => ({ job: data.jobs[h.doc], score: h.score * (1 + 0.3 * shared(data.jobs[h.doc])) })).sort((a, b) => b.score - a.score);
  else if (likes.size && !answers.text) {
    list = data.jobs.map(job => ({ job, score: shared(job) })).filter(x => x.score)
      .sort((a, b) => b.score - a.score || a.job.i.length - b.job.i.length || a.job.n.localeCompare(b.job.n, "fr"));
    found.state = "match";
  } else list = [];
  const kept = list.filter(x => fits(x.job.r, answers));
  return { state: list.length ? found.state : "none", unknown: found.unknown, jobs: kept.map(x => x.job), tooLong: list.length - kept.length };
}

// now: open from the visitor's level. later: needs a step before. again: same level or lower (change of direction).
export function stage(course, rank) {
  if (rank == null || course.e == null || course.r == null) return "open";
  if (course.r <= rank) return "again";
  return course.e <= rank ? "now" : "later";
}
const ORDER = { now: 0, open: 1, later: 2, again: 3 };

// Schools of the chosen region that respect every constraint at once
export function places(region, id, answers) {
  return (region?.courses[id] || []).map(([s, duration, cost, updated]) => ({ school: region.schools[s], duration, cost, updated }))
    .filter(({ school }) => (!answers.isPublic || school[4] === "public") && (!answers.boarding || school[5].startsWith("internat")));
}

function available(course, answers, region) {
  if (region) return places(region, course.id, answers).length > 0;
  const need = (answers.isPublic ? PUBLIC : 0) | (answers.boarding ? BOARDING : 0);
  if (!need) return true;
  return need === (PUBLIC | BOARDING) ? Boolean(course.f & 4) : Boolean(course.f & need);
}

function arrange(list, answers, region) {
  const fit = list.filter(x => fits(x.course.r, answers)), kept = fit.filter(x => available(x.course, answers, region));
  return { hidden: list.length - kept.length, tooLong: list.length - fit.length,
    courses: kept.map(x => ({ ...x, stage: stage(x.course, answers.rank) })).sort((a, b) => ORDER[a.stage] - ORDER[b.stage] || b.score - a.score || b.course.p - a.course.p) };
}

export function coursesForJob(data, job, answers, region) {
  const required = new Set(job.c);
  return arrange(data.courses.filter(c => required.has(c.id) || c.j.includes(job.id)).map(course => ({ course, score: required.has(course.id) ? 1 : 0 })), answers, region);
}

export function findCourses(data, answers, region) {
  if (!answers.text) return { state: "none", unknown: [], courses: [], hidden: 0, tooLong: 0 };
  const found = search(data.courseIndex, answers.text, answers.lang);
  return { state: found.state, unknown: found.unknown, ...arrange(found.hits.slice(0, 60).map(h => ({ course: data.courses[h.doc], score: h.score })), answers, region) };
}

export const jobUrl = id => `https://www.onisep.fr/http/redirection/metier/slug/MET.${id}`;
export const courseUrl = id => `https://www.onisep.fr/http/redirection/formation/slug/FOR.${id}`;
export const schoolUrl = id => `https://www.onisep.fr/http/redirection/etablissement/slug/ENS.${id}`;
