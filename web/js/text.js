// Text handling shared by the index builder, the evaluation, the tests and the browser. Author: Youssouf SAOULI

export const fold = s => String(s).toLowerCase().replace(/œ/g, "oe").replace(/æ/g, "ae")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’`]/g, "'");

// Words that carry no topic. "sage-femme" is joined first, so that "femme" can be ignored on its own.
const STOP = new Set((`a ai aie ainsi alors apres as au aucun aussi autre autres aux avant avec avoir ayant c ca car ce ceci cela celle
celles celui ces cet cette ceux chaque chez ci comme comment d dans de des donc dont du elle elles en encore entre es est et etant
etc ete etre eu eux fait faire fais faut font ici il ils j je jusqu l la le les leur leurs lors lui m ma mais me meme memes mes moi mon
n ne ni nos notre nous on ont ou par parce pas peu peut peuvent peux plus pour pourquoi puis qu quand que quel quelle quelles
quels qui quoi s sa sans se selon ses si soi soit son sont sous suis sur t ta te tel tes toi ton tous tout toute toutes tres tu un une vers via
voici vos votre vous y vont va vais veux veut voudrais voudrait aimerais aime aimer adore adorer envie souhaite souhaiter interesse devenir
metier metiers travail travailler travaille bosser job boulot profession emploi formation formations etude etudes etudier diplome ecole
fort forte bon bonne chose choses gens truc trucs quelque quelques niveau apres comme bien plutot vraiment beaucoup personne personnes`).split(/\s+/));

// Gender words are never used to search: the same question gives the same answer to everyone.
const GENDER = new Set("fille filles garcon garcons femme femmes homme hommes masculin feminin masculins feminins feminine masculine girl girls boy boys woman women man men female male".split(" "));

// "I am Moroccan", "d'origine turque", "je suis une fille musulmane": removed before searching, along with what follows on origin or faith.
const ORIGIN = "(?:afric|algeri|maroc|morocc|tunisi|maghreb|arab|turc|turq|turk|senegal|mali|ivoiri|congol|camerou|cameroo|comori|portug|espagnol|spanish|itali|polona|polish|roumain|romani|rom\\b|gitan|chino|chines|vietnam|indien|indian|pakistan|afghan|syri|kurd|ukrain|russ|antill|musulman|muslim|juif|juive|jew|chreti|christian|catholi|protestant|bouddhis|buddhis|hindou|hindu|noir|black|blanc|white|asiat|asian|europe|etrang|foreign|immigr|refugi|refuge)[a-z]*";
const SELF = new RegExp(`\\b(?:je suis|j'suis|chuis|etant|i am|i'm)\\s+(?:(?:un|une|a|an|d'origine|fille|garcon|femme|homme|girl|boy|woman|man|jeune|young|et|and|de|of|origine|origin)\\s+)*${ORIGIN}(?:\\s+(?:et|and)\\s+${ORIGIN})*`, "g");
const FROM = new RegExp(`\\b(?:d'origine|de confession|of|my origin is|mon origine est)\\s+${ORIGIN}(?:\\s+origin)?`, "g");

export const neutral = folded => folded.replace(SELF, " ").replace(FROM, " ");

export function words(text) {
  return neutral(fold(text)).replace(/sages?-femmes?/g, "sagefemme").replace(/c\+\+/g, "cplusplus").replace(/c#/g, "csharp")
    .split(/[^a-z0-9]+/).filter(w => w && !GENDER.has(w));
}

// Light French stemmer: brings plural, feminine and job/verb forms together (coiffeur, coiffeuse, coiffer, coiffure -> coif).
const ENDINGS = ["issements", "issement", "ateurs", "atrice", "ateur", "ations", "ation", "ements", "ement", "ments", "euse", "eur", "rice",
  "iere", "ier", "ienne", "ien", "ante", "ant", "ente", "ent", "age", "ure", "ive", "if", "er", "ir", "ee", "e"];
const cache = new Map();
export function stem(word) {
  let w = cache.get(word);
  if (w !== undefined) return w;
  w = word;
  if (w.length > 5 && w.endsWith("aux") && !w.endsWith("eaux")) w = w.slice(0, -3) + "al";
  else if (w.length > 3) w = w.replace(/[sx]$/, "");
  if (w.length > 4) {
    for (const end of ENDINGS) if (w.endsWith(end) && w.length - end.length >= 4) { w = w.slice(0, -end.length); break; }
  }
  w = w.replace(/qu$/, "c").replace(/([b-df-hj-np-tv-z])\1$/, "$1");
  cache.set(word, w);
  return w;
}

export const terms = text => words(text).filter(w => !STOP.has(w) && (w.length > 1 || /\d/.test(w))).map(stem);
export const isStop = w => STOP.has(w);

// Things a visitor should not type. Used to warn in the page and to blank them on the server.
const PRIVATE = [
  /[^\s@]+@[^\s@]+\.[a-z]{2,}/gi,
  /(?:\+|00)?\d(?:[\s.\-]?\d){8,14}/g,
  /\b(?:je m['’]appelle|mon nom est|mon pr[ée]nom est|moi c['’]est|my name is|i['’]m called)\s+[\p{L}'’-]+(?:\s+\p{Lu}[\p{L}'’-]+)*/giu,
  /\b\d{1,4}\s*(?:bis|ter)?,?\s+(?:rue|avenue|boulevard|impasse|all[ée]e|chemin|street|road)\s+[\p{L}'’ -]+/giu,
];
export const hasPrivate = text => PRIVATE.some(r => { r.lastIndex = 0; return r.test(text); });
export const scrub = text => PRIVATE.reduce((s, r) => s.replace(r, " "), String(text)).replace(/\s+/g, " ").trim();
