# Kod — Cahier des charges

Module de la suite Skouar : éditeur de code léger, complet et 100 % local. Document destiné à être donné à Mistral Code. Création pure dans le nouveau repo, mais une v1 complète a existé dans l'ancienne version (~5 700 lignes) : son relevé exhaustif sert de référence fonctionnelle, la présente cible en reprend tout le fonctionnel validé et l'enrichit des décisions ci-dessous. L'appli est déjà déclarée dans le registry (tuile non cliquable en attendant le composant) et la base Dexie skouar-kod est enregistrée dans APP_DB_MAP.

## 1. Mise en place

1.A — Rendre la tuile du launcher cliquable (le registry existe déjà, il manque le composant), avec le picto personnalisé (public/app-icons/kod.svg, duotone slate #1e293b), le tag « éditeur de code » et la description : « Éditeur de code léger : coloration, onglets, arbre de fichiers, recherche. »

1.B — Couleur d'identité : conformément aux décisions launcher/couleurs de la suite, la couleur secondaire de l'appli est par défaut la couleur de son identité (slate duetone du picto) ; plus aucun réglage libre de couleur secondaire dans l'appli. Les modes d'affichage (clair / sombre / préférence système) passent par le bouton du header.

## 2. Processus de travail (règles transverses, applicables à tout le reste du cahier)

2.A — Règles de données posées avant de coder : utiliser les conventions de persistance de la suite (Dexie, APP_DB_MAP — base skouar-kod déjà enregistrée), faire un snapshot avant tout import, et respecter la règle des champs identifiés par id (uid), jamais par nom.

2.B — Tests obligatoires à chaque étape : chaque sous-partie mergée s'accompagne de smoke UI qui simulent des clics réels. La v1 en avait déjà (13 tests de logique + smoke jsdom) : tous sont conservés et étendus à chaque nouvelle feature.

2.C — Hors scope explicites : chaque feature précise ce qu'elle ne fait PAS (les hors scope du module sont listés en section 21).

2.D — Checklist de test manuel par feature : seuls les tests jsdom tournent depuis le sandbox, le rendu réel n'est pas vérifiable de ton côté ; à chaque merge/PR, fournir une checklist courte « quoi cliquer pour vérifier » pour faciliter le tour visuel de l'utilisateur.

2.E — Architecture légère et homogène, jamais de monolithe : la v1 concentrait tout l'état et la logique dans useKodApp.tsx (2 437 lignes) ; la nouvelle découpe le code en fonctions pures testables (arbres de fichiers, pliage, diff, coloration, Emmet, résolution d'imports, diagnostics) et en composants (sidebar, onglets, éditeur, panneaux, overlays), sur le même modèle que les autres applis de la suite. Les modules purs de la v1 (store, highlight, emmet, diff, diagnostics, keymap, definitions, preview, templates, zip, lib, themes) sont repris et affinés.

2.F — Débarrasser les scories de l'ancienne version : le CSS 05-kod-cockpit.css était partagé avec Cockpit ; la nouvelle version sépare proprement les styles de Kod de ceux de Cockpit (un fichier par appli), sans régressions visuelles pour l'un ni l'autre.

## 3. Vision et contraintes

3.A — Kod est l'atelier de code du quotidien : lire, écrire, chercher, comparer et versionner du code et des documents texte, sans jamais quitter la machine. Tout ce que l'utilisateur écrit, importe ou versionne doit lui survivre : la persistance est absolue.

3.B — Contraintes absolues : 100 % hors ligne, 100 % local, aucun réseau au runtime ; aucun fichier ne quitte jamais la machine, sauf par les boutons d'export manuels (ZIP, enregistrer-sous sur disque).

3.C — Les fichiers et projets sont stockés en entier dans la base de l'appli ; l'historique, les commits et les branches vivent dans les mêmes tables, versionnées et horodatées.

3.D — Accessibilité et confort : focus-visible, skip-link, attributs aria, respect de « réduire les animations » ; popovers fermées au clic extérieur et à Échap.

## 4. Projets et arbre de fichiers

4.A — Multi-projets : sélecteur en haut de la sidebar ; créer / renommer / supprimer un projet (la suppression emporte fichiers et commits, avec confirmation claire) ; état par projet (onglets ouverts, actif, etc.) ; projet par défaut « Mon projet » créé à la volée. Migration non destructive : tout nœud sans projet est rattaché au projet par défaut.

4.B — Arbre de fichiers : dossiers/fichiers imbriqués ; création inline (à la racine ou dans un dossier), renommage inline, suppression récursive vers la corbeille du projet (cf. 4.E) ; glisser-déposer pour déplacer dans l'arbre ; pliage des dossiers persisté.

4.E — Corbeille du projet (suppression réversible) : la suppression d'un fichier ou dossier (avec tout son contenu) l'envoie dans une corbeille du projet (nœuds marqués supprimés, sortis de l'arbre), restaurable en un clic ; purge manuelle (« vider la corbeille ») avec confirmation. Cohérent avec la persistance absolue : plus aucune suppression n'est définitive sans action explicite de l'utilisateur. Hors périmètre des exports : la corbeille n'est jamais incluse dans l'export ZIP.

4.C — Import de fichiers : bouton et glisser-déposer n'importe où dans la fenêtre ; images importées en data-URL ; extensions « code » reconnues (js/ts/jsx/tsx/mjs/cjs, json, html, css/scss/less, md, py, rb, sh, yml/toml/ini/env, xml/svg, sql, java, c/h/cpp, cs, go, rs, php, lua + images + fichiers sans extension connue type Dockerfile, Makefile, .gitignore).

4.D — Hors scope : pas de synchronisation cloud ni multi-appareils, pas de partage de projet en réseau.

## 5. Fichiers réels du disque (File System Access API)

5.A — Ouvrir un dossier réel (showDirectoryPicker readwrite) : scan récursif en ignorant node_modules et .git, avec mtime ; ouvrir un fichier réel ; Enregistrer sous… (showSaveFilePicker). Les fichiers réels s'ouvrent en buffer éditable.

5.B — Changements externes : détection par polling avec option de rechargement ⟳ ou rescan manuel. Le prompt de conflit ne se déclenche QUE si le buffer a des changements non enregistrés ET que le fichier a changé sur le disque (« garder le mien / prendre le disque / comparer ») ; buffer propre = rechargement direct, sans question.

5.C — Hors scope : pas d'arborescence disque « live » illimitée ; pas de permissions d'écriture demandées au-delà du dossier choisi.

## 6. Éditeur et édition

6.A — Coloration maison par regex : ~26 langages, ~40 extensions reconnues via langOf (JS/TS, JSON, HTML/XML/Vue/Svelte, CSS/SCSS/Less, Markdown, Python, Ruby, Bash, YAML/TOML/INI, SQL, Java, C/C++, C#, Go, Rust, PHP, Lua, Perl, R, Swift, diff) ; tokens : commentaires, chaînes, mots-clés, nombres, fonctions, tags HTML, extras markdown. 5 thèmes de coloration : Par défaut, Dracula, Nord, Solarized, One Light (classe hl-* sur la racine).

6.B — Gouttière et repères : numéros de ligne, plis de blocs (clic, replier/déplier tout), signets 🔖 persistés avec navigation : panneau liste des signets du projet (clic = y aller) et raccourci signet suivant/précédent, guides d'indentation, surlignage de la paire d'accolades, statut Ln/Col en barre de statut + compteur de mots et caractères du document, ou de la sélection quand il y en a une.

6.C — Annulation et refaire (undo/redo) multi-niveaux (Ctrl+Z / Ctrl+Y) : couvre toutes les opérations d'édition (frappe, multi-curseur, sélection colonne, Emmet déplié, déplacement de lignes), indépendant de l'historique des versions (l'undo annule la frappe, l'historique archive les enregistrements — deux mécanismes distincts) ; redo propre même après déplacement du curseur.

6.D — Zoom de police (Ctrl + molette) : ajuste la taille de police à la volée ; la valeur persiste avec les réglages UI. (Le réglage par panneau reste disponible.)

6.E — Garde gros fichiers : au-delà d'un seuil (~5 Mo), avertissement clair et ouverture en lecture seule (pas de coloration étouffée ni d'UI gelée) ; seuil et comportement documentés dans les réglages.

6.F — Édition : paires auto-fermantes ; Tab/Shift+Tab indente/déindente la sélection (taille de tabulation réglable) ; indentation auto ; commenter/décommenter (Ctrl+/) ; dupliquer la ligne (Ctrl+Shift+D) ; monter/descendre la ligne (Alt+↑/↓) ; multi-curseur (Ctrl+D occurrence suivante, Ctrl+Shift+L toutes les occurrences) ; sélection rectangulaire/colonne (Alt+clic, Alt+Shift+flèches, taper = remplir la colonne).

6.G — Emmet sur Tab en html/css/vue/svelte/xml, syntaxe complète (, > ^, #id, .class, [attr], {texte}, *n, $ numéroté, ! = boilerplate HTML5 en français).

6.H — Hors scope : pas de complétion intelligente au-delà d'Emmet et des extraits (pas de LSP ni serveur de langage) ; pas de formatage automatique du code ; pas de refactoring assisté.

6.I — Sticky scroll : pendant le défilement, la ligne de contexte englobante (signature de fonction/classe la plus proche) reste épinglée en haut de l'éditeur ; implémentation simple par indentation + index des symboles existant ; désactivable dans les réglages.

6.J — Mode machine à écrire (typewriter) : le curseur reste à hauteur fixe de l'écran et le texte défile sous lui ; option désactivée par défaut, bascule rapide depuis la palette de commandes (Ctrl+K) et les réglages.

## 7. Onglets et panneaux

7.A — Onglets : ouvrir/fermer, épinglés 📌, réouvrir l'onglet fermé (Ctrl+Shift+T), menu clic droit (fermer les autres / à droite), réordonner par drag, glisser un onglet sur le bord droit = volet split vertical (éditeurs côte à côte), glisser sur le bord bas = volet split horizontal (éditeurs empilés), pastille « modifié » (dirty), bouton « + » = nouveau fichier avec choix d'extension rapide.

7.B — Panneaux : minimap cliquable, plan des symboles, mode focus (sidebar/minimap masqués, éditeur pleine largeur), aperçu rendu en split-view — Markdown (rendu maison : titres, listes, blocs de code, gras/italique/barré, liens, blockquote, hr), HTML tel quel, SVG en <img> data-URI, images.

7.C — Ctrl+S enregistrer ; enregistrer-sous sur disque pour les fichiers réels.

7.D — Statistiques de projet : petit panneau bavard calculé depuis les données en base — nombre de fichiers et dossiers, total de lignes, répartition par langage (via langOf) ; rafraîchi à l'ouverture et à l'enregistrement.

## 8. Recherche et remplacement

8.A — Dans le fichier (Ctrl+F) : compteur d'occurrences, suivant/précédent (Entrée / Maj+Entrée), bascule regex (bouton .*, backrefs $1), bascule « respecter la casse » (bouton Aa). Remplacer (Ctrl+H) : occurrence courante ou tout le fichier.

8.B — Dans tout le projet (Ctrl+Shift+F) : résultats groupés (fichier, ligne, extrait), clic = ouvre le fichier à la ligne, regex, remplacement dans tout le projet (avec compte-rendu du nombre de remplacements).

6.K — Commandes de texte classiques (dans la palette Ctrl+K, applicables au document ou à la sélection) : trier les lignes (A→Z / Z→A), supprimer les lignes en double, convertir les tabulations ↔ espaces, casse (MAJUSCULES / minuscules / Première lettre en capitale).

8.C — Navigation : Ctrl+P aller au fichier (liste filtrable en recherche floue — taper kdlgc trouve kod-logic.test.ts), Ctrl+Shift+O aller au symbole dans le fichier courant (même moteur de floue, réutilise l'index des symboles), Ctrl+G aller à la ligne, Ctrl+K palette de commandes (recherche floue elle aussi) (commandes + extraits + thèmes).

## 9. Diagnostics (panneau ⚠️ Problèmes)

9.A — Statique : TODO/FIXME/HACK/XXX, lignes > 120 caractères, espaces en fin de ligne.

9.B — Syntaxe en direct (debounced) : JS/TS via @babel/parser (chargé en dynamique), JSON/JSONC (message + position convertie en Ln/Col), YAML (tabulation en début de ligne interdite).

9.C — Hors scope : pas de diagnostics de types ni de lint configurable ; pas de correcteurs automatiques.

## 10. Aller à la définition

10.A — Ctrl+F12 / Ctrl+clic sur un mot : index des symboles du projet (fonctions/classes/const/interface/type/enum en JS-TS ; def/class en Python/Ruby ; id="…" en HTML/XML), priorité au fichier courant, sinon premier hit ; résolution des imports relatifs (./x → essaie .ts/.tsx/.js/.jsx/.mjs/.json/.vue/.svelte//index.*).

## 11. Historique local des versions

11.A — Snapshot à chaque enregistrement (si contenu changé), 50 versions max par fichier (rotation), panneau historique horodaté, diff visuel ligne à ligne (LCS, ~2 M cellules max puis diff naïf, affichage plafonné à 800 lignes), comparaison de deux versions, restauration d'une version.

11.B — Garde-fou ajouté : toute restauration (version, commit, branche) crée d'abord un snapshot de l'état courant, pour que l'opération soit toujours réversible.

11.C — Comparer deux fichiers : clic droit sur un fichier de l'arbre → « comparer avec… » → choix d'un second fichier ; réutilise le moteur de diff (même rendu que l'historique) pour une comparaison côte à côte de deux fichiers quelconques du projet.

## 12. Mini-git 100 % local

12.A — Commits à portée fichier ou projet entier (snapshot de tous les contenus + noms, message, branche courante) ; branches (créer, lister, supprimer avec confirmation) ; restauration d'un commit (écrase les fichiers du projet) ; diff via le même moteur que l'historique. Aucun serveur, tout en tables commits/branches.

12.B — Garde-fou ajouté : la restauration d'un commit affiche d'abord un résumé (nombre de fichiers impactés, pertes éventuelles) et demande confirmation ; snapshot automatique avant restauration (cf. 11.B). Ces snapshots de restauration sont étiquetés « avant restauration du commit X » pour se distinguer des versions d'enregistrement, et comptés à part, hors quota des 50 versions par fichier (l'historique de l'utilisateur reste propre).

12.C — Badges git dans l'arbre : indicateur discret à côté des fichiers modifiés depuis le dernier commit (pastille « ● ») ; l'état est recalculé à l'enregistrement et à l'ouverture du projet ; le mini-git devient visible au quotidien sans ouvrir son panneau.

12.D — Hors scope : pas de git distant (push/pull), pas de fusion à trois voies, pas de résolution de conflits ; le mini-git reste un historique nommé et navigable, pas un git complet.

## 13. Export / import ZIP du projet

13.A — zip maison (module déjà partagé src/shared/zip.ts, réutilisé par la sauvegarde globale et Skeud) : CRC32, deflate-raw via CompressionStream (fallback « stored »), lecture inverse complète (EOCD, central directory). Export du projet entier en ZIP.

13.B — Import d'un projet depuis un ZIP : crée toujours un NOUVEAU projet (jamais d'écrasement d'un projet existant, même nommé pareillement) ; l'utilisateur peut ensuite fusionner/réorganiser à la main. Aucune perte possible à l'import.

## 14. Extraits (snippets) ✂️

14.A — Par langage, libellé + corps avec tabstops numérotés : $1, $2… parcourus dans l'ordre à la touche Tab, $0 = position finale du curseur ; ajouter/éditer/supprimer ; insérer depuis la palette Ctrl+K ; partage export/import JSON (avec fusion non destructive des extraits existants).

## 15. Modèles de fichiers

15.A — 35 modèles en 5 groupes (Langages, Projet, Docs, Config, Extraits) : JS ES6, TS, HTML5, CSS, Python, JSON, YAML, Shell, SQL, README, .gitignore, package.json (minimal / Vite+Vue / SvelteKit), .editorconfig, docker-compose, CI GitHub Actions, compte-rendu, lettre de motivation, cahier des charges, to-do, tsconfig, .env.example, .eslintrc, nginx SPA, composant React TSX, hook useFetch, route Express, test vitest, classe Python, requêtes SQL, composant Vue 3, composant Svelte 5, store Pinia… avec placeholders {{titre}}.

## 16. Raccourcis clavier personnalisables

16.A — 14 actions avec défauts : save C-S, find C-F, replace C-H, gfind C-S-F, quickopen C-P, palette C-K, goto C-G, reopenTab C-S-T, dupOcc C-D, selAllOcc C-S-L, comment C-/, dupLine C-S-D, moveUp A-↑, moveDown A-↓, gotoDef C-F12 — éditables en texte (find: C-F), stockés en kv, appliqués via km(id) ; bouton « rétablir les valeurs par défaut ».

## 17. Réglages et apparence

17.A — UI persistée : onglets/actif/épinglés/fermés, dossiers dépliés, taille de police (13 par défaut, ajustable aussi au Ctrl+molette), taille de tabulation (2), retour à la ligne, thème de coloration, option « nettoyer les espaces de fin à l'enregistrement » (désactivée par défaut). Les réglages globaux (thème clair/sombre/système, largeur de sidebar, effacement des données de l'appli) restent dans le panneau ⚙️ commun à la suite, sans aucune personnalisation de couleurs (cf. 1.B).

## 18. Écrans et ergonomie

18.A — Écran principal : sidebar à gauche (sélecteur de projets + arbre + panneaux latéraux), barre d'onglets + outils au-dessus de l'éditeur, zone d'édition (split possible), barre de statut en bas (Ln/Col, état, diagnostics).

18.B — Popovers et overlays : recherche/remplacement, palette de commandes, historique, git local, extraits, modèles, réglages — toutes fermables au clic extérieur et à Échap, jamais de panneau bloquant.

18.C — A11y : navigation clavier complète (tout joignable au clavier, focus visible), skip-link, aria sur les panneaux, respect de « réduire les animations ».

## 19. Structure des données (description fonctionnelle)

19.A — Base Dexie skouar-kod (schéma v1→v3, migrations non destructives ; nœuds sans projet rattachés au projet par défaut). Tables :

- nodes : arbre fichiers/dossiers (id, parentId, projectId, name, kind, content, updatedAt) — identifiés par id, jamais par nom ; la corbeille du projet est portée par un marqueur de suppression sur les nœuds (restauration et purge sans dupliquer les données) ;
- ui : onglets, actif, ouverts/épinglés/fermés, fontSize 13, tabSize 2, wrap, thème hl, dossiers dépliés ;
- kv : snippets, keymap ;
- versions : historique local (50 max par fichier, horodatées) ;
- projects, commits, branches : mini-git local.

19.B — Convention de nommage : noms de fichiers sûrs pour l'export (caractères interdits remplacés), identifiants uid stables à travers les renommages.

## 20. Checklists de test manuel (exemples de référence)

20.1 — Projets et arbre : créer un projet, créer/renommer/supprimer fichiers et dossiers (inline et par drag), déplacer par drag, vérifier la persistance des onglets et du pliage après réouverture.

20.2 — Disque réel : ouvrir un dossier disque, éditer, enregistrer (Ctrl+S), enregistrer-sous, modifier le fichier depuis l'extérieur et vérifier le prompt de rechargement (y compris buffer modifié : garder le mien / prendre le disque).

20.3 — Édition : paires auto-fermantes, indenter/déindenter une sélection, commenter (Ctrl+/), dupliquer et déplacer des lignes, multi-curseur (Ctrl+D, Ctrl+Shift+L), sélection colonne, Emmet en HTML (dont ! = boilerplate français).

20.4 — Onglets : épingler, split par drag sur le bord droit, réouvrir l'onglet fermé, fermer les autres / à droite, pastille « modifié », nouveau fichier via « + ».

20.5 — Recherche : Ctrl+F (compteur, regex, backrefs), Ctrl+H, Ctrl+Shift+F sur tout le projet (clic = ouvre à la ligne, remplacer tout avec compte-rendu), Ctrl+P, Ctrl+G, Ctrl+K.

20.6 — Panneaux et aperçu : minimap, plan des symboles, mode focus, aperçu Markdown/HTML/SVG/images en split-view.

20.7 — Diagnostics : TODO/FIXME signalés, erreur de syntaxe JS détectée en direct avec Ln/Col, JSON invalide signalé, tabulation YAML interdite signalée.

20.8 — Aller à la définition : sur une fonction du fichier courant, sur un import relatif (résolution ./x, index.*), Ctrl+F12 et Ctrl+clic.

20.9 — Historique : enregistrer deux fois (2 versions), comparer, restaurer ; vérifier que la restauration crée un snapshot de l'état courant (retour en arrière possible).

20.10 — Mini-git : commit projet, créer/changer/supprimer une branche, restaurer un commit (confirmation + résumé affichés), diff avant/après.

20.11 — ZIP : exporter le projet, importer le ZIP → nouveau projet créé, aucun projet existant modifié, contenus conformes.

20.12 — Extraits et modèles : créer un extrait avec $0, l'insérer depuis la palette, exporter/importer en JSON (fusion non destructive) ; créer un fichier depuis un modèle avec {{titre}} remplacé.

20.13 — Raccourcis : modifier un raccourci dans les réglages (find: C-F), vérifier l'application immédiate, rétablir les valeurs par défaut.

20.14 — Réglages : taille de police, tabulation, wrap, thème de coloration, mode focus — persistance vérifiée après réouverture ; modes clair/sombre/système via le bouton du header.

20.15 — Nouveautés v2 : undo/redo multi-niveaux (frappe, multi-curseur, Emmet déplié, indépendant de l'historique) ; Ctrl+molette zoom (persistance) ; suppression → corbeille → restauration → purge avec confirmation (corbeille absente de l'export ZIP) ; bouton Aa dans la recherche (résultats différents selon l'état) ; split vertical (drag bord droit) et horizontal (drag bord bas) ; badge « ● » des fichiers modifiés depuis le dernier commit (apparaît à l'enregistrement, disparaît après commit) ; comparer deux fichiers via clic droit ; option « nettoyer les espaces de fin » activée → espaces supprimés au save ; ouverture d'un gros fichier (> 5 Mo) → avertissement + lecture seule sans gel de l'UI ; sticky scroll visible au défilement profond d'un fichier et désactivable ; mode machine à écrire bascule depuis Ctrl+K, désactivé par défaut, curseur à hauteur fixe ; panneau statistiques cohérent avec le contenu réel du projet (fichiers, lignes, langages) ; panneau signets cliquable + raccourci suivant/précédent ; Ctrl+Shift+O filtre les symboles du fichier ; recherche floue vérifiée dans Ctrl+P et Ctrl+K ; commandes de texte (tri, doublons, casse, tabs↔espaces) sur document et sur sélection ; compteur de mots en barre de statut (document, puis sélection) ; extrait avec $1/$2 parcourus à la touche Tab, curseur final en $0.

## 21. Hors périmètre (ferme)

21.1 — Pas de LSP ni serveur de langage : pas de complétion intelligente, pas de diagnostics de types, pas de refactoring automatique, pas de formatage du code.

21.2 — Pas de git distant : pas de push/pull, pas de fusion à trois voies, pas de résolution de conflits ; le mini-git reste local et nominal.

21.3 — Pas de terminal intégré, pas d'exécution de code, pas de débogueur.

21.4 — Pas de collaboration temps réel ni de partage réseau de projets.

21.5 — Pas de marketplace d'extensions ni de système de plugins ; les extensions de langages sont codées en dur dans highlight.ts.

21.6 — Pas de personnalisation libre des couleurs (ni dans l'appli, ni dans le launcher) : la couleur secondaire est celle de l'identité de l'appli (cf. 1.B).

21.7 — Pas de synchronisation cloud ni multi-appareils.

21.8 — Pas de réseau au runtime, en aucune circonstance ; @babel/parser est embarqué et chargé en dynamique localement.

21.9 — Pas d'auto-sauvegarde : l'enregistrement reste manuel (Ctrl+S, dirty badge) ; l'auto-save spammerait l'historique des 50 versions.
