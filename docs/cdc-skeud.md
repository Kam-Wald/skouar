# Skeud — Cahier des charges (v2, refonte totale)

Visionneuse + retouche d'images, 100 % local. Nom de code **« Skeud »** (non confirmé — remplaçable en un seul endroit : `name` dans `src/apps/registry.ts`, §13.C). La v1 (~2 400 lignes, bien découpée : logic/render/views/store, 23 tests logiques + 2 smoke) est reprise fonctionnellement ; l'architecture est conservée et poussée (ruban et bibliothèque en composants dédiés).

Exigence fondatrice : les outils vivent dans un **ruban à onglets façon Word**, sidebar logique à gauche, canevas central — visuellement proche de Word, moderne. Un utilisateur retouche sa première photo sans documentation.

## 1. Mise en place
- 1.A — Tuile cliquable (registry `skeud`, picto `app-icons/skeud.svg` duotone émeraude `#059669`, tag « photos », description « Visionneuse + retouche d'images (recadrage, filtres, cadres, traitement par lot). »).
- 1.B — Couleur d'identité = émeraude du picto ; aucun réglage libre de couleur secondaire ; modes clair/sombre/système via le bouton du header.

## 2. Processus de travail
- 2.A — Persistance suite : Dexie `skouar-skeud` (`APP_DB_MAP`), champs par id (uid), jamais d'écrasement silencieux ; **l'original de chaque image est TOUJOURS conservé** (non-destructif).
- 2.B — Tests obligatoires à chaque étape : logique pure testée + smoke jsdom clics réels (v1 : 23 + 2, étendus à chaque feature).
- 2.C — Hors scope explicites par feature (liste consolidée §12).
- 2.D — Checklist de test manuel dans chaque PR.
- 2.E — Architecture conservée : `logic.ts` pur, `render.ts` (Canvas 2D maison), `views/`, `store.ts` ; CSS propre à Skeud (`src/styles/13-skeud.css`), jamais fusionné.

## 3. Vision et contraintes
- 3.A — Simili Photoshop léger pour le plaisir perso : redresser, éclaircir, caviarder, embellir (cadres, grain, planches), préparer au format réseaux sociaux. Original sacré, toute retouche réversible.
- 3.B — 100 % hors ligne/local ; blobs en IDB ; rendu 100 % Canvas 2D maison (aucune lib, aucun asset).
- 3.C — Intuitivité maximale : presets visuels avec miniatures, vocabulaire du quotidien, première retouche réussie sans formation.
- 3.D — Design proche de Word, moderne : ruban en haut, canevas central sur fond neutre, sidebar gauche.
- 3.E — Accessibilité : clavier complet, focus visible, Échap ferme les popovers, animations réduites respectées, contrastes OK en clair et sombre.

## 4. Stockage
- 4.A — Base `skouar-skeud`, table `images` : { id, name, type, size, w, h, blob (version éditée), orig (original conservé), createdAt, updatedAt, edited? } + table `kv` (EditState par image, preRestore) + table `versions` (historique, §13.B). En IDB les octets sont stockés en `Uint8Array` et re-enveloppés en `Blob` à la lecture (les Blob jsdom ne clonent pas proprement — browsers OK).
- 4.B — Export/import bibliothèque en **ZIP maison** (`src/shared/zip.ts`) : manifest.json + `images/<id>.<ext>` + `orig/<id>.<ext>` ; avant tout import : export de sécurité automatique téléchargé + `snapshotBeforeImport()` ; fichier invalide → échec propre sans rien toucher (`parseSkExport`).
- 4.C — « Enregistrer » non destructif : le blob édité remplace `blob`, `orig` intact.

## 5. Modèle de données
- 5.A — `SkImage` (cf. 4.A) ; `EditState` = état d'édition courant (recadrage, rotation, miroirs, redimension, filtres, cadre, calques, template), source de l'undo/redo et du rendu final, persisté par image (kv `edit:<id>`).
- 5.B — Calques typés (v2) : image (modes de fusion), texte (police, taille, couleur, fond+opacité, interligne, gras/italique, alignement, multiligne, position), sticker, forme (flèche/cercle/surlignage/numéro), masque (rectangle flou/pixelisé) ; presets filtres/cadres (20 + pack grain 10), « Mes presets », templates export, layouts de montage.

## 6. Vue « Bibliothèque » (sidebar)
- 6.A — « Importer » très visible en haut + glisser-déposer n'importe où + **Ctrl+V** (capture → image) ; recherche par nom ; tri (date/nom/taille) ; bloc « Récents » (5 dernières éditées). **Décision §13.A : bibliothèque plate** (pas d'albums).
- 6.B — Grille de miniatures : renommage au clic, remplacer (original conservé), dupliquer (« copie »), supprimer avec toast « Annuler », badge « éditée » ; sélection multiple par cases → lot ou montage.
- 6.C — État vide guidé : « glisse ta première photo », 100 % local, original toujours conservé.

## 7. Éditeur — ruban à onglets (Word)
- 7.0 — Ruban en haut repliable en un clic ; canevas central toujours visible pendant les réglages ; barre d'état en bas (dimensions, zoom, « sauvegardé à HH:MM »). Onglets : Ajuster / Filtres / Cadres / Calques / Exporter.
- 7.0b — Onglets de fichiers ouverts (« + » au-dessus du canevas) : actif surligné, fermeture en un clic, EditState persisté par image (rien perdu en changeant d'onglet).
- 7.0c — Popover « i » depuis la barre d'état : dimensions, format, poids, dates, original conservé.
- 7.A — Ajuster : recadrage au drag + ratios verrouillables + presets formats réseaux sociaux nommés + grille des tiers + saisie chiffrée (x, y, l, h) + annulation ; rotation 90° + miroirs H/V + rotation libre ±45° (slider) + redressement par ligne tracée ; gomme magique (tolérance de teinte, PNG transparent) ; pipette (Alt+clic → hex copié) ; redimensionnement (dimensions de sortie, ratio verrouillable cadenas, saisie pixels) ; zoom Fit/100/200/slider + Ctrl+molette + pan (Espace) ; comparatif avant/après draggable ⟷.
- 7.B — Filtres : 10 sliders repliables (luminosité, contraste, saturation, sépia, N&B, teinte, flou, inversion, température, netteté) + bouton « Auto » (stats locales d'histogramme) ; 20 presets en miniatures + pack « grain & analog » (10 presets procéduraux) ; « Mes presets » (sauvegarder/appliquer/supprimer) ; réinitialisation un clic.
- 7.C — Cadres : 30 presets procéduraux Canvas 2D, miniatures sur l'image courante ; réglages fins (couleur/épaisseur, rayon, vignette, passe-partout, déchiré/brûlé combinables) ; indice « filet = SUR l'image / passe-partout = marge AUTOUR ».
- 7.D — Calques typés façon Photoshop : liste ordonnée réordonnable au drag, œil de visibilité, opacité, mode de fusion, renommage, duplication, suppression ; manipulation directe sur le canevas (poignées : déplacer/redimensionner/tourner), magnétisme (snap centre/bords, bouton « centrer » H/V, Alt ignore le snap), nuancier des couleurs récentes partagé.
- 7.E — Exporter : PNG/JPEG/WebP (qualité réglable, **mémorisée d'une session à l'autre**), taille estimée en Ko ; WebM animé (filtre ondule 2/3/5 s) si MediaRecorder dispo ; palette 5 couleurs dominantes (clic = copie hex) ; 6 templates 1 clic avec aperçu (Post Insta 1:1, 4:5, Story, Réel, Carte postale, Citation).

## 8. Comportements transverses
- 8.A — Undo/redo (↶/↷) ; édition persistée par image (quitter/revenir ne perd rien) ; « Revenir à l'original » en un clic + toast « Annuler ».
- 8.B — Lot : sélection multiple → réglages + format → export ZIP (`skeud-lot-Nimages.zip`).
- 8.C — Montage planche : 2–6 photos, layouts de grille, espacement/fond → PNG ajouté à la bibliothèque.
- 8.D — Pipeline `renderEdit` conservé : filtres → rotation/miroirs → recadrage → redimensionnement → cadre → calques ; Canvas 2D pur.
- 8.E — Popover « ? » ; raccourcis Ctrl+Z/Y, Ctrl+S, +/-, Échap.

## 9–11. Design / ergonomie / checklists
Voir CDC source : disposition Word moderne (§9), parcours naturel 3 clics max, popovers Échap/clic extérieur, checklists détaillées 11.1–11.9 (bibliothèque, ajuster, filtres, cadres, calques, exporter, transverses, v2, ergonomie).

## 12. Hors périmètre (ferme)
- 12.1 — Pas d'IA d'image (génération, détourage auto, upscale) ; 12.2 — pas de CMJN/profils ICC ; 12.3 — pas de RAW/HEIC en entrée (PNG/JPEG/WebP) ; 12.4 — pas de masques de fusion complexes ni sélections avancées (calques typés simples, masque rectangulaire uniquement) ; 12.5 — pas de réseau/compte/télémétrie ; 12.6 — pas de personnalisation libre des couleurs (émeraude seule).

## 13. Questions tranchées
- **13.A** : bibliothèque **plate** (recherche + tri + récents, pas d'albums).
- **13.B** : historique de versions par image (~10 horodatées, rotation, restauration avec snapshot de sécurité `preRestore:<id>` hors quota) **dès la v1 (SK1)**.
- **13.C** : « Skeud » reste le nom de code provisoire, remplaçable uniquement dans `src/apps/registry.ts` ; nom final avant le tour visuel.

## 19. Découpage en sous-parties (réalisé)
- **SK1 — Fondations (réalisé #177)** : tuile cliquable (registry `component`), `docs/cdc-skeud.md`, store `skouar-skeud` v1→v2 (images en `Uint8Array` en IDB re-enveloppés en Blob à la lecture, kv, versions + rotation 10 + `preRestore`), logique pure v1 portée telle quelle (**23 tests**), bibliothèque sidebar (import bouton + glisser-déposer fenêtre + Ctrl+V, recherche, tri date/nom/taille, bloc Récents, grille : renommage au clic, remplacer avec original conservé, dupliquer « copie », supprimer simple/en lot avec toast Annuler 8 s, badge « éditée », sélection multiple avec barre lot/montage), aperçu + popover historique de versions (enregistrer/restaurer + snapshot sécurité + Annuler), export/import ZIP bibliothèque via `src/shared/zip.ts` (manifest validé par `parseSkExport`, export de sécurité auto + `snapshotBeforeImport` avant import, invalide refusé proprement), `13-skeud.css` (v1 + bibliothèque), launcher-smoke (14 tuiles, wip 2→1, tuile skeud `/app/skeud`), smoke 3 tests. Patch défensif `zip.ts` (repli non compressé si `Blob.stream` indisponible).
- **SK2 — Éditeur coquille (réalisé #178)** : `render.ts` v1 porté (Canvas 2D maison : filtres → rotation/miroirs → recadrage → redimension → cadre → calques v1), `views/EditorView.tsx` — **ruban à onglets repliable** (Ajuster/Filtres/Cadres/Calques/Exporter, onglet actif surligné, panneaux stub SK3–SK6), **onglets de fichiers ouverts** (« + » ouvre une autre image de la bibliothèque, actif surligné, fermeture ✕, EditState persisté par image en kv), canevas central sur fond neutre avec rendu live `renderEdit`, **barre d’état** (dimensions de sortie `outDims`, zoom Fit/100/200/slider + Ctrl+molette, « sauvegardé à HH:MM », popover ⓘ infos image + original conservé), undo/redo ↶↷ (Ctrl+Z/Y), **« Revenir à l’original »** avec toast Annuler 8 s, **Ctrl+S** = rendu → blob remplacé (original intact) + version auto (§13.B) + indicateur de sauvegarde ; smoke 1 test (canvas 2D stubbé en jsdom).
- **SK3 — Onglet Ajuster (réalisé #179)** : `views/AjusterPanel.tsx` + `views/CanvasStage.tsx` + `magic.ts` — outils à puces (recadrer avec grille des tiers + saisie chiffrée x/y/l/h, redresser par ligne tracée, gomme magique à tolérance réglable, pipette Alt+clic), ratios verrouillables (ASPECT_PRESETS + SOCIAL_PRESETS réseaux sociaux nommés), rotation 90°/miroirs H/V + rotation libre ±45° (`fineRot`, bornes `fineBounds` prises en compte dans `outDims` et `renderEdit`), redimension par saisie pixels avec cadenas de ratio, comparatif avant/après à ligne draggable (2 canevas superposés), zoom Fit/100/200/slider + Ctrl+molette ; gomme magique = `eraseColor` (PNG transparent, original intact) et pipette = copie hex + nuancier `skcolors` (kv, 8 max) ; toast `skouar:toast` branché dans SkeudApp ; 9 tests logiques (presets sociaux, parseHex/hexOf/colorDist, lineAngleDeg, clampFine, eraseMask, fineBounds/outDims) + 2 smoke jsdom (recadrage/ratio/rotation/redimension/comparatif, ligne/gomme/pipette avec vrais événements pointer).
- **SK4 — Filtres & Cadres (réalisé #180)** : onglet **Filtres** (`views/FiltresPanel.tsx`) — 10 réglages fins en sliders repliables (`FILTER_SLIDERS`), bouton **Auto** (histogramme local `lumaStats`/`autoFilter` : luminosité/contraste calculés sur les pixels, aucun service externe), 20 presets en vignettes avec aperçu CSS (`cssFilter` sur dégradé), pack **grain & analog** 10 presets procéduraux (`GRAIN_PRESETS` + `applyGrain` dans `render.ts`, rendu Canvas 2D seedé `mulberry32` : grain, poussière, rayures, halation, VHS), **Mes presets** persistés en kv `skpresets` (dédup par label/combinaison, max 20), réinitialisation 1 clic ; onglet **Cadres** (`views/CadresPanel.tsx`) — 30 presets avec vignette rendue réellement sur la photo courante (`PresetThumb` → `renderEdit` à 96 px), réglages fins (filet couleur/épaisseur, rayon, vignette, passe-partout couleur/taille, cinémascope) + indice pédagogique filet/passe-partout ; `EditState.grain` ajouté (rétrocompatible, `?? null`) ; 9 tests logiques + 2 smoke jsdom.
- **SK5 — Calques typés (réalisé #181)** : 5 types de calques (`Layer` = texte / sticker / image / forme / masque, tous avec nom, visibilité 👁, opacité, rotation) ; palette façon Photoshop (`views/CalquesPanel.tsx`) : liste réordonnable ↑↓, renommage, duplication, suppression, œil, curseur d'opacité, mode de fusion pour les images (normal/produit/écran/superposition = double exposition via `primeImage` + `globalCompositeOperation`) ; manipulation directe sur le canevas (`CanvasStage` mode `layer`) : clic = sélection, drag = déplacement avec **aimantation** centre/bords (`snapCoord`, Alt ignore), poignée bas-droite = redimensionnement, poignée haute = rotation, boutons Centrer H/V ; formes vectorielles (flèche, cercle, surlignage, numéro d'étape), **masque de confidentialité** (flou/pixelisé) ; nuancier des couleurs récentes (`skcolors`) applicable au texte/forme ; migration rétrocompatible (`normalizeEdit`/`normalizeLayer`, calques v1 complétés) ; rendu `renderEdit` : visibilité/opacité/fusion/rotation par calque, image depuis cache bitmap, masque copié depuis le canevas puis flou/pixelisé ; 12 tests logiques + 2 smoke jsdom (CRUD 5 types + édition texte + visibilité/opacité/ordre/duplication/centrage ; sélection/drag/redimensionnement au pointer).
- **SK6 — Exporter & transverses** (§7.E, §8.B–E) : prévu.
