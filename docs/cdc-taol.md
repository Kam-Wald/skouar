# Taol — Cahier des charges

Module de la suite Skouar : tableur local complet, en français, 100 % hors ligne. La v1 (~4 756 lignes) est citée par le CDC global comme référence de qualité pour les réécritures : son moteur de calcul pur et testé (logic.ts, 47 tests) est conservé et étendu, son UI (TaolApp.tsx, 1 971 lignes) est redécoupée. L'appli est déjà déclarée dans le registry (tuile wip en attente du composant) ; base Dexie skouar-taol via createAppDb.

## 1. Mise en place

1.A — Rendre la tuile du launcher cliquable (le registry existe, il manque le composant), avec le picto personnalisé (public/app-icons/taol.svg, duotone violet #7c3aed), le tag « tableur » et la description : « Tableur local : formules (SOMME, MOYENNE, SI…), multi-feuilles, export CSV, impression. »

1.B — Couleur d'identité : la couleur secondaire de l'appli est par défaut la couleur de son identité (violet duetone du picto) ; plus aucun réglage libre de couleur secondaire dans l'appli. Les modes d'affichage (clair / sombre / préférence système) passent par le bouton du header.

## 2. Processus de travail (règles transverses)

2.A — Règles de données posées avant de coder : conventions de persistance de la suite (Dexie, APP_DB_MAP — base skouar-taol déjà enregistrée), champs identifiés par id (uid), jamais d'écrasement silencieux.

2.B — Tests obligatoires à chaque étape : les tests v1 (47 tests de logique + 3 smoke jsdom) sont conservés, étendus à chaque nouvelle fonction ou feature ; chaque sous-partie mergée s'accompagne de smoke UI simulant des vrais clics.

2.C — Hors scope explicites par feature (hors scope du module en section 15).

2.D — Checklist de test manuel par feature dans chaque PR (les tests jsdom tournent en sandbox, le rendu réel est vérifié par l'utilisateur).

2.E — Architecture légère, jamais de monolithe : conserver et étendre le moteur pur (logic.ts : tokenizer, parser, évaluation, 41 fonctions) ; découper l'UI (TaolApp.tsx) en composants (barre d'outils, barre de formule, grille, onglets de feuilles, boîtes de dialogue, graphiques) et fonctions pures UI-testables (sélections, presse-papiers, ViewState tri/filtres). Le CSS propre à l'appli reste dans son propre fichier numéroté (09-taol.css).

## 3. Vision et contraintes

3.A — Taol est le tableur du quotidien : calculer, trier, mettre en forme, visualiser en graphiques et exporter des données, sans jamais quitter la machine. Persistance absolue.

3.B — 100 % hors ligne, 100 % local, aucun réseau au runtime ; aucune donnée ne quitte la machine sauf par les boutons d'export manuels (CSV, impression/PDF).

3.C — Français natif : noms de fonctions français (SOMME, MOYENNE, SI…), VRAI/FAUX, nombres décimaux à virgule, dates FR.

3.D — Accessibilité : navigation clavier complète, Échap ferme éditions et boîtes, prefers-reduced-motion respecté.

## 4. Classeurs et stockage

4.A — Multi-classeurs : créer, renommer, dupliquer, supprimer (confirmation + résumé du contenu) ; sélecteur en haut de l'appli ; état (feuilles, feuille active, cellule active, ViewState) par classeur. Le classeur v1 est migré sans perte comme classeur par défaut (migration non destructive).

4.B — Persistance : sauvegarde auto debounced 400 ms ; au chargement recalcWorkbook recalcule tout ; si la lecture échoue → seed en mémoire, jamais d'écrasement silencieux.

4.C — Seed d'exemple : feuille « Feuil 1 » avec Élève/Note (Ana 15, Tom 12) et B4 = MOYENNE(B2:B3).

4.D — Historique local des versions du classeur : snapshot horodaté à chaque sauvegarde significative (rotation ~50 par classeur) ; panneau historique ; comparaison avant restauration (cellules modifiées avant/après) ; snapshot automatique « avant restauration » hors quota, toujours réversible.

4.E — Hors scope : pas de synchro cloud ni multi-appareils ; pas de classeur partagé en réseau.

## 5. Modèle de données

5.A — Sheet : { id, name, cells: Record<'A1', Cell>, cf?, merged?, validations?, widths?, rowHeights?, hiddenRows?, hiddenCols?, charts? }.

5.B — Cell : { v?, f?, s? } ; CellValue = number | string | boolean | null | { e: code erreur }.

5.C — Classeur : { id, name, sheets, activeSheetId, activeCell } — feuilles identifiées par id (uid), jamais par nom ; résolution par id puis par nom (insensible à la casse) pour les formules inter-feuilles.

## 6. Moteur de calcul (module pur, testé)

6.A — Tokenizer + parser maison (tokenize, parseFormula) → AST → evalNode + recalcWorkbook. Résolution des feuilles par id puis par nom, insensible à la casse.

6.B — 41 fonctions en français : SOMME, MOYENNE, MIN, MAX, NB, NBVAL, SI, SI.CONDITIONS, ET, OU, NON, RECHERCHEV, SOMME.SI / NB.SI / MOYENNE.SI (+ .SI.ET), ARRONDI, ARRONDI.SUP, ARRONDI.INF, ENT, MOD, ABS, PUISSANCE, ESTNUM, ESTTEXTE, ESTVIDE, ESTERREUR, TEXTE, AUJOURDHUI, DATE, JOUR, MOIS, ANNEE, JOINDRE, CONCAT, NBCAR, GAUCHE, DROITE, STXT.

6.C — Opérateurs et références : + - * / ^, comparaisons = <> < <= > >=, unaire - ; références A1 et absolues $A$1, plages A1:B2, inter-feuilles NomFeuille!A1:B2 ; erreurs typées #DIV/0!, #VALEUR!, #NOM?, #REF!… ; critères avec opérateurs et jokers (*, ?) pour les .SI et RECHERCHEV.

6.D — Saisie : parseInput (=… → formule, nombre FR à virgule, 50%, VRAI/FAUX, dates ISO ou FR avec style date auto, sinon texte) ; fmtDisplay (VRAI/FAUX, précision 12 chiffres).

6.E — Ajustement des formules : shiftRefs (copier-coller), moveRefs, insertRowsWb / deleteRowsWb / insertColsWb / deleteColsWb, serializeFormula.

6.F — Hors scope : pas de VBA/macros ; pas de fonctions matricielles dynamiques ; pas de fonctions réseau.

## 7. Grille et édition

7.A — Grille A1 ; sélection cellule/plage (clic + Maj + drag), sélection non contiguë (Ctrl+clic) ; sélection ligne/colonne entière ; barre de formule ; édition (Entrée/Échap) ; commentaires par cellule.

7.B — Complétion des formules à la frappe : liste filtrable des fonctions (signature + description), Tab/Entrée complète.

7.C — Saisie des plages au clic pendant l'édition d'une formule.

7.D — Auto-complétion par colonne + validation bloquante par liste (validations[col]).

7.E — Presse-papiers : interne (valeurs + formules ajustées + mise en forme) et externe TSV (tsvSerializeRange/tsvParse) ; coller spécial : valeurs / formules / mise en forme uniquement.

7.F — Remplissage et annulation : Ctrl+D / Ctrl+R ; poignée ⬒ avec recopie incrémentée intelligente (séries 1,2 → 3,4 ; lundi → mardi ; janvier → février…) + menu « copier / incrémenter » ; Ctrl+Z / Ctrl+Shift+Z undo/redo par snapshots.

7.G — Navigation : Ctrl+F recherche (feuille ou classeur, portée réglable, résultats groupés par feuille), Ctrl+H remplacer (occurrence / feuille / classeur), Ctrl+G / F5 atteindre une cellule, Ctrl+; / Ctrl+Maj+; date / heure courante.

7.H — Barre d'état : sur sélection de nombres, SOMME / MOYENNE / NB (cliquable pour changer) ; indicateur « sauvegardé à HH:MM ».

7.I — Zoom − / + / 100 %, volets figés jusqu'à la cellule active, masquer/afficher lignes et colonnes.

## 8. Feuilles, structure, tri/filtres

8.A — Multi-feuilles : onglets en bas, + Nouvelle feuille, renommage (double-clic), duplication, suppression (confirmation).

8.B — Structure : insérer/supprimer lignes et colonnes (formules ajustées) ; hauteur de ligne réglable ; ajustement auto des largeurs (double-clic bordure d'en-tête).

8.C — Tri + filtres par vue (ViewState par feuille, non destructif via viewRows) : tri asc/desc, tri multi-critères, filtres multi-valeurs par colonne.

## 9. Mise en forme

9.A — Polices : liste, taille, gras/italique/souligné, couleur du texte, couleur de fond, alignements.

9.B — Formats de nombre riches : général, nombre, entier, pourcentage, euro, date, heure, texte + format TEXTE personnalisé (JJ/MM/AAAA, HH:MM…).

9.C — Bordures, largeur de colonne en px, fusion/défusion (merged, coveredBy), sparklines.

9.D — Mise en forme conditionnelle : règles sur plage/colonne, opérateurs > < = <> between contains, fond coloré ou barres de données (cfMatch, cfBoxOf, boxMax), suppression des règles.

9.E — Styles de cellules rapides : galerie de styles prédéfinis (Titre, En-tête de tableau, Total, Chiffre-clé, Alerte…).

9.F — Polices d'affichage personnalisables pour la grille (chiffres tabulaires), taille par défaut réglable.

## 10. Graphiques SVG maison

10.A — Sur une plage sélectionnée : courbe, barres ou camembert ; options en-tête / première colonne comme libellés / séries en lignes, titre, échelle « nice » (niceScale/niceFloor), aperçu live ; stockés dans sheet.charts, déplaçables, supprimables. 100 % SVG inline, aucune lib.

## 11. Export / import / impression

11.A — Export CSV français de la feuille active : BOM UTF-8, séparateur ;, décimale en virgule, échappement des ;"\n.

11.B — Import CSV (dialecte FR ; ou , avec détection, BOM acceptée) → toujours une NOUVELLE feuille, jamais d'écrasement ; valeurs typées au mieux ; largeurs ajustées.

11.C — Presse-papiers TSV dans les deux sens.

11.D — Impression / PDF via window.print() + options : orientation, ajuster à la largeur, répéter la ligne d'en-tête, zone d'impression = sélection.

11.E — Export/import du classeur complet (JSON) : « exporter ce classeur » ; « importer un classeur » → toujours un NOUVEAU classeur. Panneau « Mes classeurs » (tailles, exports).

11.F — Hors scope : pas de XLSX/ODS ; CSV et TSV suffisent ; pas d'export PDF direct autre que l'impression navigateur.

## 12. Écrans et ergonomie

12.A — Écran principal (implémenté) : **sidebar de structure à gauche** (jamais vide, cohérente avec les autres applis : liste des classeurs avec nb de feuilles + bouton « + Nouveau classeur », puis liste des feuilles du classeur actif avec nb de cellules, clic = navigation) ; dans le conteneur principal : **barre supérieure fine** (sélecteur de classeur + gestion du classeur : Mes classeurs, Renommer, Dupliquer, Supprimer 2 clics, Exporter/Importer JSON), puis **ruban à onglets thématiques qui reste dans le cadre** (pas de débordement à droite) : Accueil (copier/coller/coller spécial/coller texte + polices, gras/italique/souligné, couleurs, alignements, formats de nombre, commentaire), Insertion (graphique), Données (rechercher Ctrl+F, remplacer Ctrl+H, export/import CSV), Style (bordures, fusion/défusion, sparkline, conditionnelle, styles rapides, effacer la mise en forme), Affichage (figer/libérer les volets, police de la grille, historique des versions, imprimer/PDF) ; barre de formule ; **grille qui remplit tout le conteneur** (zone dédiée flex:1, tableau en largeur mini 100 %, défilement interne, première ligne horizontale normale) ; barre d'état en bas (cellule, stats, sauvegardé à, zoom) ; onglets de feuilles en bas.

12.B — Boîtes et popovers fermables à Échap et au clic extérieur, jamais bloquantes.

## 13. Structure des données

13.A — Base Dexie skouar-taol (table kv). Chaque classeur a sa clé (uid) ; la clé v1 `workbook` est migrée comme premier classeur ; versions à part, étiquetées, hors quota. Sauvegarde auto debounced 400 ms ; échec de lecture → seed mémoire sans écriture.

13.B — Feuilles par uid, cellules en A1 ; formats d'échange CSV/TSV sûrs (BOM, échappements).

## 14. Checklists de test manuel — cf. PR de chaque sous-partie.

## 15. Hors périmètre (ferme)

15.1 — Pas de fonctions IA ni génération de formules par modèle (réseau exclu, moteur déterministe et local).
15.2 — Pas de macros, VBA ni scripts.
15.3 — Pas de tableaux croisés dynamiques.
15.4 — Pas de lecture/écriture XLSX ni ODS : CSV/TSV uniquement.
15.5 — Pas de collaboration temps réel ni partage réseau.
15.6 — Pas de synchronisation cloud ni multi-appareils.
15.7 — Pas de personnalisation libre des couleurs : couleur d'identité de l'appli (cf. 1.B).
15.8 — Pas de réseau au runtime, en aucune circonstance.
