<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/brand/logo-dark.png"><img src="docs/brand/logo-light.png" alt="Balise" height="72"></picture></p>

# Balise : où mène ce que tu aimes ?

🇬🇧 [English version](README.md)

**[Ouvrir le site](https://youssouf-saouli.github.io/balise/)**, rien à installer.

![Page d'accueil avec un champ de recherche et un poteau indicateur de métiers](docs/screenshots/desktop-fr-home.png)

Un site gratuit de **Youssouf SAOULI** qui aide les élèves et étudiants à trouver des métiers et des formations. Ils disent ce qu'ils aiment, leur niveau, leur région et leurs contraintes. Le site répond avec de vraies fiches, issues des données ouvertes de l'**Onisep** :

- des métiers sur un poteau indicateur, avec les années d'études à prévoir depuis leur niveau ;
- les formations qui y mènent : accessibles maintenant, plus tard, ou pour changer de voie ;
- les établissements par région, avec le statut, l'internat et le coût publié ;
- un lien vers la fiche officielle, avec sa date, pour chaque métier et chaque formation.

Quand rien ne correspond, il le dit. En français et en anglais. Une balise montre le chemin sur un sentier.

## Le lancer sur son ordinateur

- **Windows :** double-cliquer sur `scripts/run.bat`
- **macOS / Linux :** `./scripts/run.sh`

Le site s'ouvre sur http://localhost:8095. Seul Python est nécessaire. Guide pour débuter : [INSTALL.fr.md](docs/INSTALL.fr.md).

## Données

1 148 métiers, 5 758 formations (4 404 avec un lieu connu) et 9 339 établissements, version du **1er décembre 2026**, licence ODbL 1.0. Détails : [DATA-LICENSES.md](docs/DATA-LICENSES.md).

## Qualité de la recherche

La recherche se fait dans le navigateur. Quatre méthodes ont été comparées sur des questions étiquetées à la main (`eval/questions.json`). Part des questions avec une bonne réponse dans les cinq premiers résultats :

| Méthode | Test : 33 métiers | Test : 12 formations | Contrôle final : 20 métiers | Contrôle final : 5 formations |
|---|---|---|---|---|
| TF-IDF (référence) | 97 % | 50 % | 55 % | 40 % |
| **BM25F + lexique (retenue)** | **94 %** | **92 %** | **65 %** | **80 %** |
| Analyse sémantique latente | 94 % | 50 % | 70 % | 80 % |
| BM25F + analyse sémantique | 97 % | 75 % | 65 % | 80 % |

Ce sont des premiers passages, sur des questions qui n'ont pas servi aux réglages. Le premier test a montré que la règle « rien trouvé » refusait 8 vraies questions sur 45. Elle a été remplacée par trois réponses : correspond, correspond en partie avec un avertissement, rien. Au contrôle final, cette version refusait encore 4 vraies questions sur 25, toutes en anglais, et répondait sans avertissement à 2 questions hors sujet sur 10. Le lexique anglais a été complété ensuite, sans nouvelle série de questions inédites depuis.

Les séries sont petites et aucun professionnel de l'orientation n'a relu les étiquettes. BM25F a été gardée parce qu'elle trouve mieux les formations et n'ajoute aucun vecteur à télécharger.

## Vie privée et équité

- La recherche se fait dans le navigateur : la question n'est ni envoyée, ni gardée, ni visible dans l'adresse. Seul le bouton IA, facultatif, l'envoie à Groq, et la page le dit. Pas de compte, pas de cookie, pas de statistiques de visite.
- La page demande de ne pas écrire de nom ni de coordonnées, et bloque la recherche quand elle en repère.
- Les mots sur le genre ou l'origine sont ignorés. Des tests automatiques vérifient qu'ils ne changent pas les résultats.

## Limites

- Les places en apprentissage ne sont pas dans les données ouvertes de l'Onisep ; le site renvoie vers le catalogue officiel.
- « Accessible depuis ton niveau » est une estimation (niveau de sortie moins durée), pas une règle d'admission.
- Les tournures inhabituelles et les questions en anglais marchent moins bien.

## Comment ça marche

```
pipeline/download.py   fichiers officiels, contrôle de la licence, SHA-256
pipeline/extract.py    fichiers bruts -> web/data/*.json
pipeline/index.mjs     index de recherche (BM25F)
web/                   le site : HTML, CSS, modules JavaScript simples
web/js/search.js       moteur de recherche, commun au site, aux tests et à l'évaluation
api/ask.js             résumé par IA facultatif (Groq), inactif sans clé
eval/                  questions étiquetées, comparaison, résultats
tests/                 node --test
```

Reconstruire les données (environ 70 Mo à télécharger) et lancer les tests, avec Node 22 ou plus récent :

```bash
python3 pipeline/download.py && python3 pipeline/extract.py && node pipeline/index.mjs
npm test
```

Comparer les méthodes : `pip install -r eval/requirements.txt`, puis `node eval/run.mjs dev --export && python3 eval/lsa.py && node eval/run.mjs test`.

## Le mettre en ligne gratuitement

Chaque envoi lance les tests, puis publie `web/` avec GitHub Pages (`.github/workflows/pages.yml`). Dans votre copie, choisir une fois **Settings > Pages > Source : GitHub Actions**.

**Résumé par IA, facultatif.** GitHub Pages ne peut pas faire tourner de serveur : la page appelle donc `api/ask.js` sur Vercel. Pour votre propre copie, y importer le dépôt sans commande de build et renseigner `GROQ_API_KEY` et `GROQ_MODEL` dans les variables d'environnement de Vercel. Un bouton apparaît alors. Les faits viennent des fiches publiées, les lignes sans numéro de source valable sont supprimées et chaque visiteur a environ 5 essais par jour (comptés en mémoire, donc approximatifs).

## Licence

Code : [MIT](LICENSE). Données : ODbL 1.0.
