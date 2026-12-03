# Skrid — Cahier des charges

Module de la suite Skouar : traitement de texte riche doublé d'un atelier d'écrivain, 100 % local. Document destiné à être donné à Mistral Code. La v1 (~2 076 lignes) est fonctionnellement très complète mais sans aucun test dédié (priorité absolue de la v2) et monolithique (SkridApp.tsx, 1 738 lignes) : tout le fonctionnel est repris, l'architecture est redécoupée. L'appli est déclarée dans le registry (tuile wip) ; base Dexie skouar-skrid.

Exigence fondatrice de Camille (à soigner particulièrement) : l'utilisateur lambda doit se retrouver immédiatement sur un traitement de texte familier — les outils d'écrivain ne doivent jamais donner le sentiment d'un second logiciel. Fusion texte + écrivain avec une logique ergonomique unique et un design cohérent du premier au dernier pixel.

## 1. Mise en place

1.A — Rendre la tuile du launcher cliquable (le registry existe, il manque le composant), avec le picto personnalisé (public/app-icons/skrid.svg, duotone ambre #d97706), le tag « écriture » et la description : « Traitement de texte léger, pensé pour écrire un livre (chapitres, compteurs, export PDF). »

1.B — Couleur d'identité : conformément aux décisions launcher/couleurs de la suite, la couleur secondaire de l'appli est par défaut la couleur de son identité (ambre duetone du picto) ; plus aucun réglage libre de couleur secondaire dans l'appli. Les modes d'affichage (clair / sombre / préférence système) passent par le bouton du header.

## 2. Processus de travail (règles transverses, applicables à tout le reste du cahier)

2.A — Règles de données posées avant de coder : utiliser les conventions de persistance de la suite (Dexie, APP_DB_MAP — base skouar-skrid), respecter la règle des champs identifiés par id (uid), et ne jamais écraser silencieusement les données de l'utilisateur (échec de lecture → seed en mémoire, sans écriture).

2.B — Tests obligatoires à chaque étape — PRIORITÉ ABSOLUE : la v1 n'avait aucun test dédié Skrid (seuls des tests transverses). La v2 rattrape ça dès la première sous-partie : la logique pure (extra.ts : wordCount, ficheHtml, htmlToMarkdown, standaloneHtml, wordHtml, todayKey, streakOf, lastNDays) est testée unitairement, et chaque sous-partie mergée s'accompagne de smoke UI simulant les clics réels.

2.C — Hors scope explicites : chaque feature précise ce qu'elle ne fait PAS (les hors scope du module sont listés en section 15).

2.D — Checklist de test manuel par feature : seuls les tests jsdom tournent depuis le sandbox, le rendu réel n'est pas vérifiable de ton côté ; à chaque merge/PR, fournir une checklist courte « quoi cliquer pour vérifier » pour faciliter le tour visuel de l'utilisateur.

2.E — Architecture légère et homogène, jamais de monolithe : la v1 concentrait toute l'UI dans SkridApp.tsx (1 738 lignes) ; la nouvelle découpe en composants (barre d'outils/ruban, feuille, sidebar, fiches, stats, exports) et modules purs (comptage, conversions, streak), sur le modèle des autres applis. Les styles quittent 04-apps-misc.css (fichier fourre-tout) pour un CSS propre à Skrid.

## 3. Vision et contraintes

3.A — Skrid est le traitement de texte du quotidien et l'atelier des livres : écrire une lettre comme un chapitre 12, sans jamais quitter la machine. Tout ce que l'utilisateur écrit doit lui survivre : la persistance est absolue (autosave + undo/redo persistés entre sessions).

3.B — Contraintes absolues : 100 % hors ligne, 100 % local, aucun réseau au runtime ; correction orthographique FR native du navigateur ; PDF maison (aucune lib PDF) ; dépendances autorisées au cas par cas (règle Camille) : légères et apportant un vrai service (ex. la lib d'import .docx, cf. 11.C), embarquées et fonctionnant 100 % hors ligne ; images en data-URL.

3.C — Ergonomie de la fusion (exigence de Camille) : l'utilisateur non-écrivain ouvre Skrid et voit un traitement de texte connu — feuille, règles, curseur, ruban. Les outils d'écrivain (plan, fiches, objectifs, stats) vivent dans des espaces dédiés clairement délimités (onglets du ruban, vues), jamais saupoudrés dans l'éditeur. Un utilisateur lambda peut ignorer tout l'atelier sans jamais le rencontrer ; un écrivain y accède sans friction.

3.D — Design cohérent : la feuille, le ruban, les fiches, les stats partagent le même langage visuel (polices, icônes, espacements, couleurs de l'identité ambre) — un seul logiciel, pas deux collés.

## 4. Documents et stockage

4.A — Base Dexie skouar-skrid (table kv) : état complet SkridState dans la clé state — { bookTitle, docs, currentId, daily (mots/jour), pdf (options PDF) } — plus hist:past / hist:future pour l'undo/redo persisté entre sessions (conservé).

4.B — SkridDoc : { id, title, content (HTML), parentId?, wordTarget?, updatedAt, comments? (sélection → {text, at}), kind?: 'chapter'|'fiche'|'memo', ficheType?, fields?, pinned?, color? } — identifiés par id. Seed : « Mon livre » + « Chapitre 1 ».

4.C — Sidebar redimensionnable (largeur partagée avec Karneto, 180–440 px), titre du livre éditable ; « + Nouvelle page » très visible en haut de la sidebar (ajout v2, règle ergonomique : la page est LA notion de la vue Document — le mot « chapitre » n'existe pas dans cette vue) : clic → page blanche prête à écrire ; nouveau sous-chapitre / mémo / fiche restent disponibles dans la vue Écrivain ; dupliquer, supprimer (confirmation + annulation rapide).

4.G — La page, notion unique de la vue Document (ajout v2, clé de la fusion ergonomique) : tout contenu est une page pour l'utilisateur lambda (nouvelle page blanche en un clic, très visible aussi dans la barre d'onglets et en tête des templates) ; une page devient chapitre uniquement depuis la vue Écrivain (placée dans le plan, objectif de mots) — la notion d'écrivain est une propriété de page, jamais un préalable ; livre vierge → le seed propose une page blanche, pas un chapitre.

4.D — Historique de versions par chapitre (ajout v2, règle Kod) : snapshot horodaté de chaque chapitre à chaque session d'écriture (rotation ~50 versions par chapitre) ; liste par chapitre (horodatée), comparaison avant restauration (mots ajoutés/retirés surlignés), snapshot de sécurité automatique avant toute restauration (étiqueté « avant restauration », hors quota) ; la règle est transverse à la suite — aucune perte d'écriture possible.

4.E — Fusion de chapitres (ajout v2) : sélection de deux chapitres → « fusionner » : le contenu du second s'ajoute au premier (confirmation avec résumé, annulation rapide) ; le chapitre fusionné est supprimé proprement.

4.F — Multi-livres (ajout v2, comme les classeurs de Taol et les projets de Kod) : gestion de plusieurs livres — créer, renommer, dupliquer, supprimer (avec confirmation et résumé : nombre de chapitres) ; sélecteur visible dans la sidebar ; état complet par livre (docs, fiches, stats, options PDF) ; le livre de la v1 est migré sans perte comme livre par défaut (migration non destructive).

## 5. Vue « Document » (l'éditeur, vue par défaut)

5.A — Feuille A4 à l'écran entourée de ses règles en cm (haut/gauche) — l'expérience Word : le contenu vit sur une page, le fond de l'appli l'entoure sobrement ; pagination visuelle multi-pages (ajout v2) : les pages se suivent à l'écran à mesure que le contenu dépasse une page (pages empilées, coupure honnête, réutilise le wrap du PDF maison) ; navigation ‹ › entre chapitres au-dessus de la feuille ; en-têtes et pieds de page éditables à l'écran (ajout v2) : numérotation, titre courant, date — visibles sur la feuille, cohérents avec les options PDF existantes.

5.B — Onglets de documents (ajout v2, façon Kod) : les documents ouverts s'affichent en onglets au-dessus de la feuille : ouvrir/fermer, épinglables 📌, réordonner par drag, réouvrir l'onglet fermé, pastille « modifié », onglet actif surligné ; plusieurs chapitres, fiches et mémos consultables en parallèle ; les onglets restent à l'intérieur du livre courant (le changement de livre se fait par le sélecteur de la sidebar).

5.C — Ruban à onglets (exigence de Camille, à la manière de Taol/Word) : la barre d'outils exhaustive de la v1 (38+ polices, tailles, formats…) est structurée en ruban à onglets thématiques plutôt qu'une barre unique surchargée — Accueil (polices, tailles, gras/italique/souligné/barré, couleurs, alignements, interligne, retraits, listes), Insertion (images, tableaux, liens, ligne horizontale, commentaires, @mentions), Styles (titres H1–H4, citation, bloc code, effacer la mise en forme), Écriture (objectif du chapitre, mode focus, mode lecture, statistiques rapides), Export (PDF, HTML, Markdown, Word). Chaque onglet expose ses outils regroupés, l'outil actif surligné ; le ruban reste repliable en un clic pour l'écriture pleine largeur.

5.D — Police par défaut élégante (exigence de Camille) : une belle police de lecture choisie avec soin (embarquée dans la suite) s'affiche par défaut sur la feuille — l'ouverture de Skrid doit être un plaisir visuel immédiat, pas l'Arial du désespoir.

## 6. Éditeur riche (tout le v1 conservé)

6.A — Mise en forme : 38 polices embarquées (EMBEDDED_FONTS, nom affiché dans sa propre police) + polices système, tailles, H1–H4, gras/italique/souligné/barré (Ctrl+B/I/U), exposant/indice x²/x₂ (ajout v2), citation, bloc code, couleur de police et surlignage/fond, listes à puces / numérotées / à cocher (double-clic pour cocher), liens (créer/supprimer), tableaux (lignes/colonnes), images (insertion depuis fichier → data-URL, redimensionnement et alignement gauche/centre/droite (ajout v2)), ligne horizontale, retraits, retrait de première ligne (alinéa) et taquets de tabulation (ajout v2), alignements, interligne, effacer la mise en forme, undo/redo ↶↷ ; conversion de casse (Maj+F3 : minuscules / MAJUSCULES / Capitales) (ajout v2) ; saut de page manuel (Ctrl+Entrée) (ajout v2 — visible comme rupture dans la pagination multi-pages) ; zoom d'affichage Ctrl+molette (ajout v2 — taille d'affichage, sans changer la taille réelle du texte) ; coller sans mise en forme (Ctrl+Shift+V) (ajout v2) ; palette de caractères français (ajout v2 — guillemets « », tirets, œ, æ…, avec recherche).

6.B — Autour de la frappe : compteur de mots en bas, autosave avec indicateur discret « sauvegardé à HH:MM » (ajout v2, comme Taol — la persistance visible, jamais de doute sur l'enregistrement), Ctrl+F recherche/remplacement dans le chapitre ou dans TOUT le livre (ajout v2 — résultats groupés par chapitre, clic = ouvre le chapitre à l'endroit, remplacement à l'échelle du livre possible) avec options « respecter la casse » (Aa) et « mot entier » (ajout v2, cohérence Kod/Taol), spellcheck FR natif.

6.C — Notes de bas de page (ajout v2) : insertion de renvois dans le texte, note rendue en bas de la feuille à l'écran (façon Word, numéro en exposant + zone de notes sous le contenu) et dans l'export PDF du chapitre et du livre ; numérotation automatique ; suppression avec le renvoi.

6.D — Sommaire insérable dans le document (ajout v2) : bloc sommaire auto-alimenté par les titres H1–H2 du chapitre ou du livre, entrées cliquables pour naviguer, mis à jour à la frappe ; disponible dans l'éditeur et les exports (le sommaire auto du PDF du livre est conservé en parallèle).

6.F — Graphiques insérés (ajout v2) : insertion d'un graphique dans la page depuis un mini-tableau de données (courbe, barres, camembert), composant partagé avec Taol (le moteur de graphiques SVG maison de Taol, une seule implémentation, deux applis) ; données du graphique éditables après insertion ; rendu SVG exporté dans le PDF et le HTML.

6.G — Sélecteur d'émojis (ajout v2) : sélecteur d'émojis natif à l'insertion (caractères système, poids nul, recherche par catégorie) ; les émojis sont du texte ordinaire, exportés partout. Les icônes Lucide restent réservées à l'interface (ruban, fiches, sidebar), pas au contenu des pages.

6.H — Commentaires en marge 💬 : sélection → commentaire (stocké dans doc.comments, rendu en span surligné non éditable) ; références @fiche cliquables : popover « @ » au curseur pour mentionner une fiche/mémo, clic = ouvre la fiche ; panneau raccourcis ?.

## 7. Modes d'écriture

7.A — Mode focus 🎯 (chrome masqué, texte au centre) et mode lecture 📖 (plein écran, taille de police A−/A+, Échap quitte). Les deux respectent « réduire les animations ».

7.B — Mode machine à écrire (ajout v2) : le curseur reste à hauteur fixe (tiers médian de l'écran), le texte remonte sous lui ; option désactivée par défaut, bascule dans l'onglet Écriture et le panneau raccourcis ; compatible avec le mode focus (les deux combinables).

## 8. Vue « Écrivain » (le plan du livre)

8.A — Plan hiérarchique : chapitres et sous-chapitres, drag & drop pour réordonner, monter/descendre ↑↓, objectifs de mots par chapitre 🎯 (wordTarget), compteur de mots par chapitre, export du livre en PDF 📄.

8.B — Fiches & mémos (exigence de Camille : design moderne et aéré) : 11 types de fiches (Personnage, Lieu, Objet, Créature, Organisation, Événement, Concept, Citation, Idée d'intrigue, Glossaire, Autre) avec champs dédiés, chacune avec son icône propre et son identité visuelle, formulaires modernes et aérés (cartes nettes, espacements généreux, champs libellés clairement) — pas des formulaires admin tristes ; fiches hors plan/stats/export PDF du livre ; mémos 📝 épinglables 📌 et colorables. Les fiches Personnage gagnent un champ relations (ajout v2) : liens vers d'autres fiches avec nature (ami, ennemi, famille…).

8.C — Chronologie du livre (ajout v2) : frise chronologique visuelle des fiches Événement, ordonnées (ordre narratif ou daté), cliquables → ouvre la fiche ; vit dans la vue Écrivain, conforme à la progressive disclosure ; utile pour vérifier la cohérence de l'intrigue.

8.D — Carte des relations (ajout v2, graphe façon Obsidian) : graphe des fiches Personnage et de leurs relations (nœuds = personnages, lignes = nature du lien), construit sur un composant de graphe partagé avec Karneto (une seule implémentation, deux usages) ; nœuds cliquables → ouvre la fiche ; vit dans la vue Écrivain.

## 9. Templates

9.A — 31 templates de texte 📋 (lettre de motivation, compte-rendu, mail de relance, démission, résiliation, réclamation, attestation, procuration, mise en demeure… pro/admin/perso/écriture) — galerie avec aperçu.

## 10. Vue « Stats »

10.A — Mots par chapitre (barres), total du livre, mots/jour sur 14 jours (graphe) + streak 🔥 (streakOf), objectifs atteints. La vue Stats reste sobre et motivante, jamais culpabilisante.

## 11. Exports

11.A — Chapitre : PDF / HTML autonome / Markdown / .doc (Word HTML) — via le PDF maison + htmlToMarkdown + standaloneHtml + wordHtml.

11.B — Livre PDF via blocs/pdf.ts (buildPdf maison, wrap de texte, polices sans/serif/mono) avec options en opt-in : « Page X sur Y » (haut et/ou bas), titre en pied de page, sommaire auto, saut de page entre chapitres, page de garde, formats A4 / A5 / livret 2×A5 sur A4 paysage, marges étroites/normales/larges.

11.C — Import de documents (ajout v2) : import .docx via lib embarquée (type mammoth, 100 % hors ligne, l'unique exception de dépendance — cf. 3.B) : titres, gras/italique, listes, tableaux, images restitués au mieux dans la feuille Skrid ; import .doc/HTML en parallèle (léger, natif) ; l'importe crée toujours un NOUVEAU document dans le livre courant (chapitre ou mémo, jamais d'écrasement) ; message clair sur ce qui n'a pas pu être converti.

## 12. Ergonomie et design (exigences transverses)

12.A — Progressive disclosure : ce qui sert à écrire une lettre est visible en premier ; ce qui sert à écrire un livre est à un clic, dans son onglet ou sa vue. Jamais l'inverse. Terminologie alignée : la vue Document ne parle que de « pages » (nouvelle page, onglets de pages) ; « chapitre » et « livre » n'apparaissent que dans la vue Écrivain.

12.B — Icônes partout où elles aident : ruban, fiches, sidebar, vues — même jeu d'icônes, même langage.

12.C — Cohérence totale : la feuille de la vue Document, les fiches de la vue Écrivain et les graphiques des Stats partagent la même typographie, les mêmes couleurs d'identité, les mêmes composants.

## 13. Structure des données (description fonctionnelle)

13.A — Une seule table kv : state (état complet, cf. 4.A) + hist:past / hist:future (undo/redo persisté). Documents identifiés par id (uid), hiérarchie par parentId, types par kind (chapter/fiche/memo). Sauvegarde auto à chaque frappe (debounced) ; aucune donnée ne quitte la machine sauf exports manuels.

## 14. Checklists de test manuel (exemples de référence)

14.1 — Éditeur : ouverture → feuille A4 + règles visibles, frappe fluide, autosave (fermeture/retour), undo/redo y compris entre sessions ; Ctrl+B/I/U, couleurs, alignements, interligne ; tableau 3×3 avec lignes/colonnes ajoutées ; image insérée ; liste à cocher cochée au double-clic ; Ctrl+F remplace une occurrence.

14.2 — Ruban : chaque onglet expose ses groupes, outil actif surligné, ruban repliable, aucune perte de fonction v1 ; police du texte affichée dans sa propre police dans la liste.

14.3 — Commentaires et mentions : sélection → commentaire en marge, span surligné ; @ mention ouvre le popover, clic sur la référence ouvre la fiche.

14.4 — Écrivain : plan avec chapitres/sous-chapitres, drag & drop, ↑↓, objectif 🎯 posé et compteur visible ; fiche Personnage avec ses champs, icône propre, design aéré ; mémo épinglé et coloré ; fiches absentes du plan, des stats et de l'export livre.

14.5 — Templates : création depuis 3 templates différents (motivation, compte-rendu, prose), contenu pré-rempli conforme.

14.6 — Stats : mots par chapitre, total, graphe 14 jours, streak 🔥 correct après 2 jours d'écriture consécutifs.

14.7 — Modes : focus (chrome masqué), lecture (A−/A+, Échap) ; raccourcis ? listés.

14.8 — Exports : chapitre en PDF/HTML/MD/.doc ouverts et conformes ; livre PDF avec sommaire auto, page de garde, livret 2×A5 ; accents français corrects partout.

14.9 — Ergonomie : un utilisateur lambda écrit une lettre sans jamais rencontrer fiches/objectifs/plan (sauf s'il va dans l'onglet) ; design cohérent entre toutes les vues ; modes clair/sombre/système.

14.10 — Essentiels v2 : recherche d'un mot dans tout le livre (résultats par chapitre, clic = ouvre à l'endroit, remplacement global testé sur une copie) ; note de bas de page insérée → rendu en bas de feuille + exportée en PDF ; sommaire inséré → entrées cliquables, mise à jour à l'ajout d'un titre H2.

14.11 — Innovation v2 : mode machine à écrire activé → curseur à hauteur fixe, texte qui remonte (et combiné avec le mode focus) ; 3 fiches Événement → chronologie visible dans l'ordre, clic = ouvre la fiche ; 4 fiches Personnage reliées → graphe des relations affiché, nature des liens lisible, nœud cliquable → ouvre la fiche ; champ relations éditable depuis la fiche Personnage.

14.12 — Classiques v2 : historique d'un chapitre → 2 versions listées, comparaison (mots ajoutés/retirés), restauration → snapshot de sécurité créé avant ; chapitre dépassant une page → page 2 visible sous la première, coupure propre ; fusion de deux chapitres → contenu combiné, second supprimé, annulation rapide fonctionnelle ; en-tête avec titre courant visible sur la feuille et retrouvé dans l'export PDF.

14.14 — Ergonomie de la page : à l'ouverture d'un livre vierge, bouton « + Nouvelle page » visible sans chercher (sidebar + barre d'onglets + templates) → page blanche immédiate, aucun mot « chapitre » à l'écran dans la vue Document ; promotion d'une page en chapitre depuis la vue Écrivain → apparaît dans le plan avec objectif ; l'utilisateur lambda peut écrire une lettre complète sans jamais voir plan/fiches/objectifs.

14.15 — Classiques Word v2 : Ctrl+Entrée → saut de page visible (page suivante) ; Ctrl+Shift+V → texte collé sans mise en forme ; Maj+F3 cycle les casses ; Ctrl+molette zoome l'affichage sans changer la taille réelle ; alinéa (retrait de première ligne) appliqué puis visible ; x² et x₂ fonctionnels ; recherche avec Aa et mot entier (résultats différents selon l'état) ; palette de caractères : « » insérés, recherche fonctionnelle.

14.16 — Médias v2 : mini-tableau 3×3 → graphique camembert inséré dans la page, données éditées → graphique mis à jour, présent dans l'export PDF ; émoji inséré via le sélecteur → visible dans la page et l'export ; tentative d'insertion vidéo → fonctionnalité absente (hors périmètre assumé).

14.13 — Travail multi-documents et import (v2) : ouverture de 3 documents → 3 onglets, épinglage, réordonnancement, document actif surligné, pastille « modifié » ; création d'un second livre, écriture, retour au premier (état intact), duplication, suppression avec confirmation ; import d'un .docx (titres, listes, images) → NOUVEAU chapitre créé, rien d'écrasé ; indicateur « sauvegardé à HH:MM » à jour après la frappe.

## 15. Hors périmètre (ferme)

15.1 — Pas de réseau au runtime, en aucune circonstance ; pas de lib PDF (générateur maison conservé).

15.2 — Pas d'IA d'écriture : pas de génération, continuation ou réécriture de texte — le moteur de Skrid est la plume de l'utilisateur, et le réseau est exclu.

15.3 — Pas d'analyse de lisibilité avancée (voix passive, score de complexité) : rejetée comme trop intrusive — Skrid n'évalue pas l'auteur.

15.4 — Pas de synchronisation cloud, ni multi-appareils, ni collaboration temps réel ; Skrid est l'atelier d'un auteur solo.

15.5 — Pas de suivi de modifications façon Word (track changes multi-contributeurs) : hors périmètre solo (les commentaires en marge couvrent la relecture personnelle).

15.6 — Pas de mise en page professionnelle type InDesign : pas de colonnes de presse, habillage d'images, veuves/orphelines avancées — Skrid écrit des livres, pas des magazines.

15.7 — Pas de personnalisation libre des couleurs (ni dans l'appli, ni dans le launcher) : la couleur secondaire est celle de l'identité de l'appli (cf. 1.B).

15.8 — Pas d'audio ni de vidéo embarqués dans les pages : trop lourds en base locale (data-URL) pour un usage marginal dans l'écriture — les médias de Skrid sont le texte, les images et les graphiques.

## 16. Découpage en sous-parties (réalisé)

- **S2 — Éditeur + ruban (réalisé #166)** : `views/DocumentView.tsx` + `parts/Ribbon.tsx` + `editor.ts` pur testé (cleanHtml, findRe/markFindings/replaceMarks avec Aa + mot entier) ; feuille A4 + règles cm, éditeur contentEditable (spellcheck FR), ruban 5 onglets repliable (Accueil/Insertion/Styles/Écriture/Export), autosave debounced + « sauvegardé à HH:MM », undo/redo persistés (hist:past/future), compteur de mots + daily, Ctrl+F recherche/remplacement dans la page, exports chapitre HTML/MD/.doc, objectif de mots 🎯, nav ‹ › entre pages. Smoke : frappe → kv + autosave, execCommand espionné, tableau 2×2, recherche Aa/mot entier/remplacer tout, undo/redo entre sessions, export MD capturé.
- **S6 — Aperçu paginé + en-têtes/pieds + notes/sommaire + graphiques + émojis/palette FR + casse/zoom/aléa + chronologie + graphe (réalisé #170)** : `pagination.ts` pur (splitBlocks/estimateHeight/paginateBlocks via le wrap du PDF maison, A4 794×1123 px, jetons `{titre}`/`{date}`/`{page}`) + `parts/PagePreview.tsx` (pages empilées à l'écran, en-tête/pied éditables persistés `state.pageHeader/pageFooter`, zone Notes) ; notes de bas de page ¹ (renvoi `sup.skrid-fn` en exposant + zone sous la feuille + section Notes dans le PDF, §6.C), sommaire insérable ☰ (bloc `skrid-toc` auto-alimenté par H1/H2, barre cliquable en édition, entrées dans les exports PDF, §6.D) ; graphiques insérés 📊 depuis mini-tableau CSV (composant **ChartView partagé avec Taol**, une seule implémentation : courbe/barres/camembert SVG, données éditables après insertion, rendu texte dans le PDF et SVG inline dans l'export HTML via renderToStaticMarkup, §6.F) ; sélecteur d'émojis 🙂 (caractères système, recherche par catégorie, §6.G) ; palette de caractères FR Ω (« » – — … œ æ €… avec recherche, §6.A) ; Maj+F3 cycle les casses, Ctrl+molette zoom d'affichage persisté `state.zoom`, alinéa (retrait de première ligne) ; chronologie des fiches Événement triées par date FR (§8.C) et carte des relations 🕸️ (graphe SVG des Personnages + champ Relations « Nom : nature », nœuds cliquables, `graph.ts`, composant prévu pour être réutilisé par Karneto, §8.D). Tests : 11 tests purs S6 (pagination, casse, toc, FR chars, émojis, charts CSV, graphe, chronologie, footnotes/sommaire/graphique dans le PDF) + smoke S6 (4 tests clics réels : aperçu paginé multi-pages + header/footer jetons + zoom persisté, note ¹ + zone Notes + sommaire cliquable, graphique inséré/modifié + émoji + « + Maj+F3 + alinéa, chronologie triée + graphe cliquable).
- **S5 — Onglets + recherche livre + commentaires/@mentions + modes (réalisé #169)** : `tabs.ts` pur (open/pin/close/reorder/reopen/nextAfterClose) + `parts/DocTabs.tsx` (onglets au-dessus de la feuille : ouvrir/fermer ✕, 📌 épinglés d'abord, drag & drop de réordonnancement, popover « réouvrir un onglet fermé », onglet actif surligné, pastille « modifié » effacée à la sauvegarde, persistance dans `state.tabs`) ; recherche Ctrl+F avec étendue « Cette page / Tout le livre » (`searchInHtml`/`replaceInHtml`/`searchBook` dans editor.ts, résultats groupés par page, clic = ouvre la page à l'endroit, « Tout remplacer » à l'échelle du livre) ; commentaires en marge 💬 (sélection → popover → `mark.skrid-comment` non éditable stockée dans `doc.comments`, clic = popover, suppression avec le renvoi ; range capturé à l'ouverture car le focus quitte l'éditeur) et @mentions (`@` au curseur → popover fiches/mémos filtrées, insertion `span.skrid-mention` cliquable → ouvre la fiche) ; modes : focus 🎯 (chrome masqué, texte centré), lecture 📖 (A−/A+, Échap quitte), machine à écrire ⌚️ (curseur à hauteur fixe, combinable au focus), panneau raccourcis « ? ». Tests : search/tabs purs (5) + smoke S5 (4 tests clics réels : onglets pin/drag/fermer/réouvrir/pastille, recherche livre groupée + remplacer tout, commentaire + suppression + @mention cliquable, modes focus/lecture/tw + ?).
- **S4 — Exports PDF maison + multi-livres + versions + fusion + import (réalisé #168)** : `pdf.ts` (buildPdf maison porté de la v1 : wrap/pagination/A4/A5/livret 2×A5, options « Page X sur Y », pied de page, sommaire auto, saut de page, page de garde, marges, polices sans/serif/mono ; `htmlToLines` H1–H4/listes cochables/pre/tableaux/images ; export page PDF + livre PDF), `versions.ts` pur (rotation 50, diffWords/diffTokens LCS) + kv `ver:<id>` et `ver:pre:<id>` (snapshot « avant restauration » hors quota) + snapshots auto 30 s après la frappe, comparaison surlignée, restauration ; multi-livres (kv `books`/`currentBook`/`book:<id>`, `state` = livre courant, migration non destructive de la v1, sélecteur sidebar + créer (page blanche 4.G)/renommer/dupliquer (ids remappés)/supprimer avec résumé + annulation rapide) ; fusion de 2 chapitres sélectionnés (confirmation avec résumé mots, annulation rapide) ; import .docx via **mammoth embarqué (seule exception de dépendance autorisée, 3.B/11.C)**, .doc/.html natifs, toujours une NOUVELLE page, `snapshotBeforeImport()` avant. Tests : pdf (7), versions (6), books (7), import (3, dont .docx e2e via zip maison) + smoke S4 (4 tests clics réels : PDF livre capturé %PDF + options persistées, versions snapshot/diff/restauration, fusion + annuler, multi-livres CRUD + annuler + import .html).
- **S3 — Écrivain + Stats + templates (réalisé #167)** : `views/EcrivainView.tsx` (plan hiérarchique : drag & drop, ↑↓, sous-chapitre, promotion page→chapitre 🖋️, objectif de mots 🎯 persisté, suppression confirmée oui/non ; fiches & mémos en cartes avec type, épinglage 📌, couleur ; galerie 31 templates → nouvelle page pré-remplie), `views/StatsView.tsx` (barres par page, total du livre, graphe 14 jours + streak 🔥, objectifs), `parts/FicheForm.tsx` (11 types de fiches, champs dédiés dont Relations pour Personnage, 📌, couleur), `templates.ts` (31 templates pro/admin/perso/création). Smoke jsdom 3 tests : plan (objectif, ↑↓, dnd, promotion, suppression), fiche Personnage (Nom + Relations persistés, épinglage) + galerie 31 → page, stats (barres, 14 j, streak 2).
- **S1 — Fondations (réalisé #165)** : tuile cliquable (registry `component`), `docs/cdc-skrid.md`, store Dexie `skouar-skrid` (kv `state` + `hist:past`/`hist:future`, seed « Mon livre » + « Chapitre 1 », non-destructif), `extra.ts` pur + tests unitaires (2.B), coquille AppShell (sidebar redimensionnable 180–440, titre du livre éditable, liste des pages, « + Nouvelle page » en haut, supprimer avec confirmation), `11-skrid.css`, launcher-smoke (wip 3→2), smoke clics réels.

---

## Lot « Mode Document simple » (réalisé)

Bascule persistée `skouar:skrid:mode` (« doc » | « roman », défaut « doc », auto « roman » si des livres
existent déjà). En mode **doc** : ruban sans l'onglet « Écriture », sidebar sans « Nouveau livre » ni
sélecteur de livre, vues limitées à « Document » — traitement de texte sans options de logiciel de roman.
