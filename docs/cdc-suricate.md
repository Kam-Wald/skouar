# Suricate (nom de code) — Cahier des charges

Module de la suite Skouar : carnet de santé des animaux de compagnie, 100 % local. « Suricate » est un nom de code provisoire : le nom final sera choisi avant le tour visuel ; le nom affiché ne vit qu'à un seul endroit (`name` dans `src/apps/registry.ts`, id `suricate`). L'appli est déclarée dans le registry ; base Dexie `skouar-suricate`.

## 1. Mise en place

1.A — Tuile du launcher cliquable (composant créé), picto personnalisé (`public/app-icons/suricate.svg`, duotone violet `#7c3aed`), tag « santé animale », description : « Le carnet de santé de tes compagnons : pesées, suivi, historique médical, rappels et préparation des consultations. »

1.B — Couleur d'identité = couleur du picto (violet), aucun réglage libre de couleur secondaire. Modes clair/sombre/système via le bouton du header.

## 2. Processus de travail (règles transverses)

2.A — Règles de données avant le code : Dexie + `APP_DB_MAP` (`skouar-suricate`), entités par id (uid), jamais d'écrasement silencieux.
2.B — Tests obligatoires à chaque étape : logique pure unit-testée, smoke jsdom à clics réels, checklist manuelle à chaque PR.
2.C — Hors scope explicites par feature (consolidés en §16).
2.D — Checklist de test manuel par feature (jsdom seul tourne côté sandbox).
2.E — Architecture légère : logique pure dans `logic.ts` (testée), vues fines dans `views/`, store Dexie séparé, un seul fichier CSS par appli (`12-suricate.css`).

## 3. Vision et contraintes

3.A — Dossier médical privé des compagnons : suivre au quotidien, garder la mémoire, ne rien oublier, savoir quand s'inquiéter, préparer les consultations — 100 % local.
3.B — 100 % hors ligne, aucun réseau au runtime ; notifications locales uniquement (API Notification, jamais de push) ; aucune dépendance externe ajoutée.
3.C — L'appli signale, elle ne diagnostique pas : bandeaux « appeler le soigneur », jamais de diagnostic ni de conseil médical.
3.D — « L'essentiel d'abord » : chaque écran répond en un coup d'œil ; toute action courante ≤ 3 clics depuis l'accueil.
3.E — Accessibilité : navigation clavier complète, focus visible, Échap ferme les popovers, « réduire les animations » respecté, contrastes vérifiés clair/sombre.

## 4. Stockage et structure de données

4.A — Base Dexie `skouar-suricate`, schéma v1 (migrations non destructrices ensuite). Tables : animals (id, name, photo, species, breed, birth, refWeight, summary, alertConfig, createdAt), measures (id, animalId, at, kind, value, note), checkItems (id, animalId, label, critical, order), checks (id, animalId, day, template, results), journals (id, animalId, at, text), medEvents (id, animalId, at, kind, motive, clinic, result, prescription, weightMeasured, nextAppt), treatments (id, animalId, name, start, end, active, dosage, notes), schedules (id, animalId, label, every, nextAt, kind), alerts (id, scope, signal, delay, meaning), foods (id, animalId, food, forWhom, quantity, effect, notes, at), foodRules (id, text, severity), contacts (id, name, usage, address, phone, hours, notes, priority), gardeItems (id, section, text, order, animalId), reminders (id, at, message, animalId), files (id, animalId, medEventId, name, kind, data, at), kv.

4.B — Export/import JSON complet de toutes les tables (exportAll/importAll) ; import = remplacement total avec export de sécurité automatique + information utilisateur ; fichier invalide → échec propre sans rien détruire.

4.C — Entités par id (uid), jamais par nom.

## 5. Modèle de données

5.A — SrAnimal : nom, photo, espèce, race, naissance/âge, poids de référence, résumé, alertConfig (seuils perte brutale/cumulée en %), createdAt.
5.B — SrMeasure : mesure datée (kind = poids ou indicateur perso, valeur, note) ; écart vs référence et tendance calculés, non stockés.
5.C — SrCheckItem (point récurrent général ou par animal, label, critical, order), SrCheck (checklist d'un jour), SrJournal, SrMedEvent, SrTreatment, SrSchedule, SrAlert, SrFood, SrFoodRule, SrContact, SrGardeItem, SrReminder, SrFile (pièce jointe pdf/image en data-URL locale).

## 6. Vue « Aujourd'hui » (dashboard ⭐, vue par défaut)

6.A — Bandeaux prioritaires en haut (alertes de seuil actives, points critiques décochés plusieurs fois, échéances < 15 j), cliquables vers l'action. Rien de vert ici.
6.B — Cartes animaux : photo, nom, âge, dernier poids en grand chiffre + flèche de tendance, badge d'alerte, prochaine échéance ; clic = fiche animal.
6.C — À faire aujourd'hui : pesée prévue, checklist non faite, rappels du jour — cochables directement.
6.D — Échéancier : 5 prochaines occurrences triées par date avec compte à rebours en jours.
6.E — Derniers événements : 5 dernières entrées, date relative (« hier », « il y a 3 jours »).
6.F — Bouton flottant (+) : peser, noter, checklist, rappel — 4 actions à un clic partout.

## 7. Vue « Animaux »

7.A — Liste (cartes photo/nom/âge/poids de réf/badge) ; création guidée < 1 min (photo redimensionnée localement, < 8 Mo) ; édition ; suppression avec toast « Annuler ».
7.B — Fiche animal = portrait de santé : identité + indicateurs personnalisés + courbe de poids intégrée, dernière checklist, derniers événements, traitements en cours, prochaine échéance.

## 8. Vue « Suivi »

8.A — Pesée express (animal → valeur → valider), écart auto vs référence, tendance semaine/mois, bandeau d'alerte au franchissement des seuils (défauts en logique pure) + lien vers le signal.
8.B — Checklist récurrente (générale + par animal, points critiques), cochable en 30 s, historique daté ; point critique décoché plusieurs jours de suite → bandeau dashboard.
8.C — Journal rapide (note datée, un champ, raccourci N).

## 9. Vue « Santé »

9.A — Historique médical : timeline par animal groupée par année, filtres par type, événement complet, pièces jointes (visualisables/téléchargeables), CRUD sécurisé.
9.B — Vaccins & rappels récurrents : échéancier par animal, bandeau < 15 j, régénération auto de l'occurrence suivante.
9.C — Traitements actifs/terminés (bornes, posologie, notes) ; aucun rappel de prise (cf. 16.7).
9.D — Signaux d'alerte « quand appeler le soigneur » (signal → délai → signification), consultables en un clic depuis toutes les vues ; seuils/logique en dur dans `logic.ts` (testés), textes par défaut éditables et exportables.

## 10. Vue « Alimentation »

10.A — Journal alimentaire (aliment, pour qui, quantité, effet, notes), tri/filtre par animal, récents d'abord.
10.B — Précautions & interdits : liste distincte, sévérité codée couleur ; les interdits remontent sur le document de garde.

## 11. Vue « Soigneurs & garde »

11.A — Carnet soignants : usage urgence/routine, coordonnées, horaires, notes d'accès ; appel direct (tel:) / copie adresse / copie numéro ; urgences en tête.
11.B — Mode garde : une routine globale par moment de la journée (matin/soir/au fil du jour), étapes par animal déroulées ; export PDF autonome téléchargeable (checklists + contacts urgence d'abord + gestes qui sauvent + interdits). Priorité v1.

## 12. Comportements transverses

12.A — Courbes : graphique par animal, ligne de référence, périodes ‹ › et raccourcis 1 mois/3 mois/1 an/tout ; indicateurs perso graphables ; rendu statique si animations réduites.
12.B — ⭐ Préparation de consultation : export en un clic depuis la fiche animal — historique récent, courbe + dernières mesures, traitements avec posologie, signaux observés, particularités, contacts, pièces jointes au choix — aperçu éditable (période, note de contexte) puis **vrai PDF téléchargeable** (génération maison réutilisant le traitement PDF de la suite).
12.C — Rappels programmés (date+heure+message+animal) : notification PWA locale à l'heure dite si l'appli est ouverte, toast sinon ; permission demandée poliment à la première utilisation. Suivi uniquement, jamais de prise de médicament (16.7).
12.D — Recherche globale : un champ, résultats groupés par type avec contexte (animal, date, extrait surligné).
12.E — Sidebar : animaux (switch rapide), rappels imminents, export 💾/import 📥 JSON, popover « ? » ; N = note de journal.
12.F — Suppression sécurisée : toast « supprimé — Annuler » (annulation immédiate), jamais de dialogue bloquant.

## 13. Design

13.A — Système partagé Skouar (header, sidebar, cartes arrondies, bandeaux rouge/ambre, toasts, popovers) — mêmes composants que Cockpit.
13.B — Accents = violet du picto ; le rouge reste réservé aux alertes.
13.C — Hiérarchie typographique forte (poids en grand chiffre = héros du dashboard), respiration généreuse, ombres légères, transitions 150–200 ms, états vides illustrés et utiles.
13.D — Chaque état existe en clair ET en sombre.

## 14. Ergonomie

14.A — ≤ 3 clics pour toute action courante (bouton + et bandeaux cliquables).
14.B — Vue active toujours identifiable ; dashboard = retour à l'essentiel en un clic.
14.C — Langage simple (« crottes », « appétit »), champs optionnels discrets.
14.D — Popovers fermables à Échap et au clic extérieur ; confirmation légère (toast « Annuler »).
14.E — États vides guidés : premier animal < 1 min, checklists et signaux préremplis mais éditables.

## 15. Écrans

15.A — Sidebar (animaux + rappels + export/import) + header + zone de vue ; 6 vues (Aujourd'hui, Animaux, Suivi, Santé, Alimentation, Soigneurs & garde) partageant les mêmes composants.
15.B — Popovers de création/édition homogènes (animal, événement médical, rappel, traitement, mesure).

## 16. Hors périmètre (ferme)

16.1 — Pas de diagnostic, conseil médical ni IA de santé. 16.2 — Pas de réseau, cloud, multi-appareils, partage. 16.3 — Pas de push serveur (notifications locales seulement si l'appli est ouverte). 16.4 — Aucune donnée envoyée, aucun compte, aucune télémétrie. 16.5 — Pas de gestion financière. 16.6 — Pas de base vétérinaire en ligne. 16.7 — Pas de rappels de prise de médicament.

## 17. Checklists de test manuel (référence)

17.1 à 17.12 — voir CDC original (dashboard, animaux, pesée/seuils, checklist, santé/pièces jointes/vaccins, traitements, signaux, alimentation, soignants/garde PDF, consultation ⭐, transverses courbes/rappels/recherche/export-import, design & ergonomie).

## 18. Questions ouvertes tranchées (30 nov.)

Export PDF natif téléchargeable (consultation + document de garde), génération réutilisant le traitement PDF de la suite ; pièces jointes médicales DANS le périmètre (chaque appli gère ses médias) ; contenus de référence : logique/seuils en dur dans `logic.ts` (testés), textes par défaut éditables et exportables ; mode garde : une routine globale par moment de journée avec étapes par animal déroulées.
18.A — Nom final à choisir avant le tour visuel ; nom de code remplaçable en un seul endroit (registry).

## 19. Découpage en sous-parties (réalisé)

- **SU1 — Fondations (réalisé #171)** : registry (id `suricate`, nom unique dans `registry.ts`), picto `suricate.svg` duotone violet, `docs/cdc-suricate.md`, store `skouar-suricate` schéma v1 (15 tables + kv, `APP_DB_MAP` + data-safety), seed non destructif (alertes par défaut + checkItems généraux), `logic.ts` pur testé (12 tests : âge, deltaPct/tendance/seuils, nextOccurrence, upcoming, dueReminders, criticalStreak, groupByYear, relDate, DEFAULT_ALERTS, searchAll), exportAll/importAll + `parseSuricateExport` (validation stricte) + export de sécurité auto + `snapshotBeforeImport` avant import (§4.B), coquille AppShell (6 vues stub, sidebar compagnons/rappels/export-import/« ? », FAB + 4 actions, N = note journal), `12-suricate.css`, launcher-smoke (14 tuiles), smoke 3 tests (coquille, note N persistée, export/import avec refus propre et remplacement total + sécurité).
- **SU2 — Animaux + dashboard Aujourd'hui (réalisé #172)** : `media.ts` (photo redimensionnée localement, plafond 8 Mo, garde canvas), `data.ts` (`loadData()` des 15 tables), store v2 (index `animalId` sur `reminders`, migration non destructive) + `deleteAnimalCascade`/`restoreAnimalCascade`/`animalRowsSnapshot`, formulaire compagnon guidé (`AnimalForm.tsx`, champs décimaux en `inputMode="decimal"` pour accepter la virgule), vue Animaux (liste, fiche = portrait de santé avec courbe de poids ChartView, mesures/checklist/événements/traitements/échéance, édition, suppression en cascade + toast Annuler 8 s), vue Aujourd'hui (bandeaux rouge seuil de poids / ambre points critiques échéants < 15 j, cartes animaux avec dernier poids + tendance + badge + prochaine échéance, « à faire aujourd'hui » cochable, échéancier 5, derniers événements 5 en dates relatives), smoke 2 tests.
- **SU3 — Suivi (réalisé #173)** : logique pure ajoutée (PERIODS/pointsInPeriod, kindsOf, signalForAlertKind, customKindAlert — 5 tests), `SrAnimal.customKinds` (indicateurs perso avec unité/réf/seuil propre, préservés à l’édition), `toggleCheckRow` partagé, vue Suivi : pesée express (animal → grandeur → valeur → valider, virgule acceptée, date, note) avec écart auto vs réf + bandeau rouge au franchissement du seuil (lien vers le signal « quand appeler ») et régénération de l’occurrence pesée, courbe ChartView avec ligne de référence et périodes › ‹ 1 mois / 3 mois / 1 an / Tout, indicateurs personnalisés graphables comme le poids avec leur propre seuil d’alerte, checklist du jour cochable + ajout/suppression de points (critique, portée général/animal) + historique daté + bandeau point critique décoché N jours, journal rapide avec liste et suppressions, toutes les suppressions avec toast Annuler 8 s ; smoke 2 tests.
- **SU4 — Santé (réalisé #174)** : vue Santé complète — historique médical en timeline groupée par année (`groupByYear`) avec filtres par type (visite/vaccin/traitement/mesure), formulaire d’événement complet (motif, clinique, diagnostic, prescription, poids mesuré, prochain RDV) + pièces jointes PDF/images stockées localement (`fileToDataUrlChecked`, 8 Mo max, images redimensionnées, lien télécharger + aperçu image), CRUD avec toast Annuler ; vaccins & rappels récurrents (création/édition, bouton « Fait » qui régénère l’occurrence suivante via `nextOccurrence`, bandeau < 15 j) ; traitements actifs/terminés avec posologie et bouton « Terminer » (aucun rappel de prise, §16.7) ; signaux « quand appeler le soigneur » éditables/persistés (table alerts), accessibles en un clic depuis la sidebar (bouton rouge) et depuis tous les bandeaux (dashboard poids → signaux, §6.A) ; smoke 2 tests.
- **SU5 — Alimentation + Soigneurs & garde + PDF garde (réalisé #175)** : vue Alimentation (journal des essais avec filtre par compagnon, récents d’abord, effets observés ; règles précaution/interdit à pastille couleur, triées, éditables) ; vue Soigneurs & garde (carnet soignants urgences en tête, lien `tel:` + copie numéro/adresse, mode garde par moment de journée avec étapes par compagnon, **export PDF du document de garde** via le moteur PDF maison de Skrid : `gardePdfLines` pure (7 tests) + contacts clés + gestes qui sauvent + checklists + routine + interdits + particularités) ; suppressions avec Annuler ; smoke 2 tests.
- **SU6 — Consultation ⭐ + rappels/notifications + recherche globale (réalisé #176)** : export consultation depuis la fiche animal ou la vue Santé (`ConsultView`) avec aperçu éditable (période 30/90/180/365 j, note de contexte, pièces jointes récentes au choix) puis PDF téléchargeable via le moteur Skrid (`consultPdfLines` pure + `sparkline` ASCII pour la courbe : identité, historique récent, mesures, courbe, traitements en cours, signaux observés, contacts, PJ) ; rappels programmés (date+heure+message+compagnon, R ou bouton +) avec permission demandée poliment à la première utilisation (`fx.ts`) et notification locale au tick 30 s si l’appli est ouverte (`reminders.ts`, toast sinon, jamais de rappel de prise §16.7) ; recherche globale dans la sidebar (`searchAll`, résultats groupés par type avec extrait surligné <mark>, clic = ouvre la bonne vue pour le bon compagnon) ; aide-mémoire enrichi (N, R, recherche) ; smoke 2 tests + 2 tests purs. **Suricate est terminé** (nom de code remplaçable dans le registry, §18.A).
