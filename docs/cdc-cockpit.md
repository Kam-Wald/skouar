# Cockpit — Cahier des charges

Module de la suite Skouar : cockpit de productivité et de focus, 100 % local. La v1 (~2 728 lignes, 35 tests) est bien découpée (logique pure + vues) : la structure est conservée et étendue, le CSS partagé avec Kod est séparé. L'appli est déclarée dans le registry (tuile wip en attente du composant) ; base Dexie skouar-cockpit.

## 1. Mise en place

1.A — Rendre la tuile du launcher cliquable (le registry existe, il manque le composant), avec le picto personnalisé (public/app-icons/cockpit.svg, duotone orange #ea580c), le tag « productivité & focus » et la description : « Pilotage de ta journée : minuteurs Pomodoro, suivi du temps, kanban, matrice urgent/important, rituels. »

1.B — Couleur d'identité : la couleur secondaire de l'appli est par défaut la couleur de son identité (orange duotone du picto) ; plus aucun réglage libre de couleur secondaire dans l'appli. Les modes d'affichage (clair / sombre / préférence système) passent par le bouton du header.

## 2. Processus de travail (règles transverses)

2.A — Règles de données posées avant de coder : conventions de persistance de la suite (Dexie, APP_DB_MAP — base skouar-cockpit), champs identifiés par id (uid), jamais d'écrasement silencieux.

2.B — Tests obligatoires à chaque étape : les tests v1 (33 tests de logique + 2 smoke jsdom) sont conservés, étendus à chaque nouvelle fonction ou feature ; chaque sous-partie mergée s'accompagne de smoke UI simulant des vrais clics.

2.C — Hors scope explicites par feature (hors scope du module en section 15).

2.D — Checklist de test manuel par feature dans chaque PR (les tests jsdom tournent en sandbox, le rendu réel est vérifié par l'utilisateur).

2.E — Architecture légère et homogène : conserver la découpe vertueuse de la v1 (logique pure testée dans logic.ts, vues fines dans views/, store Dexie séparé, fx WebAudio isolées). Séparer le CSS partagé avec Kod (05-kod-cockpit.css → un fichier par appli, sans régression visuelle pour l'un ni l'autre) : `10-cockpit.css`.

## 3. Vision et contraintes

3.A — Cockpit est le poste de pilotage de la journée : se concentrer (minuteurs), organiser (kanban, matrice), entretenir ses rituels (checklists, fermeture) et apprendre de ses données (revue, conseils), sans jamais quitter la machine.

3.B — Contraintes absolues : 100 % hors ligne, 100 % local, aucun réseau au runtime ; notifications locales uniquement (API Notification du navigateur, jamais de serveur push) ; bip WebAudio maison, aucune dépendance externe ajoutée.

3.C — Ergonomie au premier plan (exigence explicite) : navigation toujours visible, vue active toujours identifiable, retour à l'accueil en un clic, chaque vue explique en une ligne ce qu'elle fait. La page principale (Aujourd'hui) doit être visuellement attrayante : cartes nettes, hiérarchie visuelle claire, typographie propre, accents colorés harmonisés.

3.D — Accessibilité et confort : navigation clavier complète (focus visible, Échap ferme les popovers), respect de « réduire les animations » (minuteurs et barres de respiration en affichage statique).

## 4. Stockage et structure de données

4.A — Base Dexie skouar-cockpit (schéma v1→v2, migrations non destructrices, champs ajoutés avec ?? null au chargement : due, tags, goalId, recur, target, count). Tables : sessions (id, at, taskId), tasks (id, col, createdAt, doneAt), routines, dayChecks (id, day, routineId), shutdowns (clé = day), kv, subtasks, dayItems, goals, reminders.

4.B — Export / import JSON complet de toutes les tables (exportAll/importAll). Garde-fou : l'import étant un remplacement total, un export de sécurité est créé automatiquement avant tout import (et l'utilisateur en est informé) — l'import ne peut jamais détruire des données de façon irréversible. Validation du fichier à l'import (parseCkExport) + snapshot global `snapshotBeforeImport()` avant tout import.

4.C — Entités identifiées par id (uid), jamais par nom.

## 5. Modèle de données

5.A — CkTask : titre, colonne kanban (todo/doing/done), estMin (estimation), urgent, important, couleur, valeur ★ 1–5, createdAt/doneAt, actualMin (temps réel cumulé), due (AAAA-MM-JJ), tags #…, goalId, recur (daily ou jour de semaine 0–6).

5.B — CkSubtask (sous-tâches cochables), CkRoutine (label + picto + target : 0 = case à cocher, >0 = compteur quantitatif), CkDayCheck / CkDayItem (checklist du jour), CkShutdown (rituel de fermeture : done + note + heure), CkGoal (objectif de semaine), CkReminder (rappel programmé), CkSession (kind focus/pause/custom/interrupt, plannedSec, actualSec, at, energy 1–5, taskId).

## 6. Vue « Aujourd'hui » (page principale)

6.A — 4 modes de minuteur : Pomodoro personnalisable (focus/pause/longue pause/cycles via pomodoroPlan, plan de segments), compte à rebours, chrono, respiration 4-7-8 (Inspire 4 s / Retiens 7 s / Expire 8 s, barre horizontale façon cohérence cardiaque) ; 4 techniques guidées en 1 clic (Pomodoro 25/5, 52/17, Respiration 4-7-8, Timebox 10 min) ; barre de progression des segments du plan : pastilles visuelles du cycle en cours (🍅🍅⬜⬜ + pause).

6.B — Fin de session : bip WebAudio + notification OS + toast, session enregistrée + note d'énergie 1–5 + tâche liée avec cumul du temps réel ; compteur d'interruptions 😵 (bouton dédié, session interrupt) ; titre d'onglet = temps restant en cours ; raccourci Espace = start/stop.

6.C — La grenouille du jour 🐸 (Eat the Frog, méthode Brian Tracy) : la « tâche du jour 🎯 » devient la grenouille — LA tâche la plus importante, sélectionnable en un clic depuis le kanban, mise en scène sur la page Aujourd'hui avec un bouton « Focus grenouille » (Pomodoro lancé directement dessus) ; suggestion intelligente si aucune grenouille n'est choisie ; persistée d'un jour à l'autre jusqu'à être faite.

6.D — Reprise de minuteur : l'état du minuteur en cours est persisté (type, temps écoulé, début, tâche liée) ; à la réouverture, si une session était en cours, proposer « reprendre (12:34 restants) ? » ou « abandonner ». Un minuteur ne meurt jamais à la fermeture d'onglet ou au rafraîchissement.

6.E — Checklist journalière en 2 panneaux distincts (🔄 routines persistantes avec compteurs −/+ | 📌 items du jour) + 🌅 « Nouvelle journée » (décoche, vide, efface l'énergie du jour, laisse 2 cases) + encart « Énergie du jour » à 4 smileys cochables 😫→😄 (persisté kv `ck:mood:<jour>`) ; rituel de fermeture 🌙 (case + note « prochaine action de demain », note d'hier affichée le matin) ; rappels programmés 🔔 (date+heure+message, notification PWA locale à l'heure dite) ; objectifs de semaine 🎯 ; gestion complète : créer, modifier, supprimer une routine persistante, un item, un objectif ou un rappel.

## 7. Vue « Kanban »

7.A — 3 colonnes, drag & drop des cartes, réordonnancement manuel au sein d'une colonne (drag intra-colonne, ordre manuel persisté = tri par défaut « Mon ordre »), limite WIP 3 avec bandeau d'alerte (wipExceeded) ; édition de carte complète (titre, estimation, couleur, valeur ★, urgent/important, échéance 📅 avec pastille aujourd'hui/en retard ⚠️ et saisie de dates naturelles — « demain », « vendredi », « 25/12 », « dans 3 jours » → date résolue automatiquement, tags, objectif, récurrent 🔄, sous-tâches ☑) ; tri (création/échéance/valeur/estimation), recherche + filtres par tags (filterTasks/allTags), import de liste 📋 (coller du texte, une tâche par ligne, puces retirées).

7.B — Suppression sécurisée : supprimer une tâche ou une session affiche un toast « supprimé — Annuler » (annulation immédiate) ; jamais de dialogue bloquant, mais jamais définitive à la va-vite.

## 8. Vue « Matrice Eisenhower »

8.A — 4 quadrants (Faire maintenant / Planifier / Déléguer / Supprimer) en panneaux teintés modernes avec pastille colorée (pas de bordure haute) + conseil par quadrant, drag & drop entre quadrants (quadOf).

## 9. Vue « Revue »

9.A — Barres de focus sur 7 jours (focusByDay), énergie moyenne par jour (energyByDay), interruptions par jour, prévu vs réel (estVsActual), Pareto des tâches terminées (80 % de la valeur), tendance semaine vs semaine ▲/▼ % (weekTrend), bilan de la semaine (reviewSummary) + copie de la revue en Markdown 📄 (presse-papiers), bilan des objectifs de semaine (goalProgress), historique des sessions éditable/supprimable ✏️ (label, minutes, énergie).

9.B — Navigation entre semaines : flèches ‹ › semaine précédente / suivante sur toute la Revue (graphiques, Pareto, tendance, bilan recalculés sur la semaine affichée) ; semaine courante accessible en un clic.

9.C — Heatmap annuelle du focus : carte de chaleur type GitHub (365 cases, intensité orange = minutes de focus), plage 12 mois glissants, générée depuis les sessions.

## 10. Vue « Conseils »

10.A — adviceFor : règles basées sur les propres données de l'utilisateur — découper les grosses tâches (> 2 h), WIP dépassé, règle des 2 minutes, ≥ 3 interruptions aujourd'hui, rituel de fermeture manquant hier, < 25 min de focus aujourd'hui, meilleure heure d'énergie (bestEnergyHour), Pareto — max 5 conseils, sans bullshit + 10 conseils généraux fixes.

## 11. Comportements transverses

11.A — Sidebar : stats du jour (min de focus aujourd'hui, tâches en cours / limite WIP) ; navigation 5 vues ; popover ⚡ tâche rapide (raccourci N) ; export 💾 / import 📥 JSON ; rappels vérifiés à chaque tick (toast + Notification OS si permission accordée, askNotifPermission).

11.B — Sessions : enregistrées à la fin de chaque minuteur (focus/pause/custom/interrupt) avec énergie optionnelle.

11.C — Palette de commandes (Ctrl+K) : palette à la Kod (recherche floue, même geste dans toute la suite) listant les actions principales — créer une tâche, démarrer Pomodoro / chrono / respiration, nouvelle routine, nouveau rappel, aller à chaque vue, exporter, basculer le mode — entrée = exécute.

11.D — Sons de focus WebAudio : générateur de bruits de couleurs (brun / rose / blanc, volume réglable), produit en temps réel par WebAudio (poids nul, zéro fichier) ; pas de sons figuratifs synthétiques ; coupe automatiquement avec le minuteur ; silencieux par défaut.

11.E — Tâches récurrentes : quand une tâche récurrente passe en « done », un clone « todo » est créé à la prochaine occurrence (quotidien ou jour de semaine), sans doublon (nextRecurAt/spawnRecurring).

## 12. Ergonomie et design (exigence explicite)

12.A — Ne jamais se perdre : la vue active est toujours surlignée dans la navigation ; chaque vue a un titre et une ligne d'explication ; passage fluide entre les 5 vues, jamais de tunnel.

12.B — Page principale attrayante : la vue Aujourd'hui est la vitrine — minuteur central proéminent, cartes nettes et colorées avec l'identité orange, états vides élégants et explicites (première visite : exemples de routines prêts à activer, pas de page déserte).

12.C — Polices et styles soignés : typographie propre et cohérente avec la suite, composants visuels homogènes entre les vues (cartes, badges, boutons).

## 13. Écrans et ergonomie

13.A — Écran principal : sidebar (stats + nav + popover tâche rapide + export/import), zone de vue active plein cadre ; les 5 vues partagent les mêmes composants de base.

13.B — Popovers et dialogues : tâche rapide, édition de tâche, rappel, éditeur de session — fermables à Échap et au clic extérieur, jamais de panneau bloquant.

13.C — Aide-mémoire des raccourcis : popover « ? » listant tous les raccourcis et gestes (Espace, N, Ctrl+K, drag & drop…), accessible depuis la sidebar.

## 14. Checklists de test manuel (exemples de référence)

14.1 — Minuteurs : lancer un Pomodoro 25/5 (titre d'onglet = temps restant, Espace = start/stop), fin de session → bip + notification + énergie demandée ; interruptions 😵 comptées ; chrono et compte à rebours ; respiration 4-7-8 (barre animée, statique si animations réduites).

14.2 — Aujourd'hui : tâche du jour liée au minuteur (temps réel cumulé dessus) ; checklist en 2 panneaux (routines avec compteurs, items du jour, 🌅 Nouvelle journée) + encart Énergie du jour (4 smileys) ; rituel de fermeture 🌙 (note du jour, note d'hier affichée le matin) ; rappel 🔔 à l'heure dite (notification locale) ; objectifs de semaine.

14.3 — Kanban : drag & drop entre colonnes, WIP 3 → bandeau d'alerte, édition complète de carte (échéance avec pastilles ⚠️, tags, récurrent, sous-tâches), tri et filtres, import de liste (3 lignes → 3 tâches).

14.4 — Matrice : panneaux teintés avec pastille colorée, déplacement de tâches entre quadrants (urgent/important mis à jour), conseil affiché par quadrant.

14.5 — Revue : barres de focus 7 jours, énergie, interruptions, prévu vs réel, Pareto, tendance ▲/▼ ; copie Markdown dans le presse-papiers ; édition/suppression d'une session.

14.6 — Conseils : provoquer un WIP dépassé → le conseil apparaît ; max 5 affichés.

14.7 — Récurrence : tâche récurrente quotidienne passée en done → clone « todo » créé sans doublon.

14.8 — Export / import : export JSON, import → données remplacées ET export de sécurité créé automatiquement avant remplacement ; import d'un fichier invalide → erreur claire, rien n'est perdu.

14.9 — Ergonomie : vue active toujours surlignée, Échap ferme tout popover, navigation clavier complète, page Aujourd'hui attrayante (états vides élégants à la première visite), modes clair/sombre/système.

14.10 — Essentiels v2 : minuteur lancé → fermeture/rafraîchissement de l'onglet → réouverture → proposition de reprendre avec le temps restant correct (et l'abandon propre) ; Revue : flèche ‹ → semaine précédente affichée (graphiques et tendance recalculés), retour semaine courante en un clic ; suppression d'une tâche → toast « Annuler » fonctionnel ; modification d'une routine persistante et d'un objectif de semaine → changement visible et persisté.

14.11 — Innovation v2 : heatmap annuelle visible dans la Revue (intensité = minutes de focus, navigation 12 mois) ; Ctrl+K ouvre la palette (créer tâche, démarrer Pomodoro, nouvelle routine, aller aux vues) ; bruit brun démarré/arrêté avec le minuteur, volume réglable, silencieux par défaut ; grenouille 🐸 : sélection d'une carte ★ → affichée en Aujourd'hui → « Focus grenouille » lance le Pomodoro dessus → persistance jusqu'à terminaison, suggestion intelligente si aucune choisie.

14.12 — Classiques v2 : carte déplacée en haut de sa colonne → l'ordre manuel persiste après réouverture (et le tri « Mon ordre » est le défaut) ; popover « ? » liste Espace, N, Ctrl+K ; champ échéance : « demain » et « dans 3 jours » → dates résolues correctement ; plan Pomodoro en cours → pastilles des segments affichées (celles passées distinctes de celles à venir).

## 15. Hors périmètre (ferme)

15.1 — Pas de serveur push ni de notifications distantes : uniquement l'API Notification locale du navigateur.

15.2 — Pas de synchronisation cloud ni multi-appareils ; pas de partage/collaboration.

15.3 — Pas de réveils garantis appli fermée : les rappels ne sonnent que si l'appli est ouverte (notification PWA locale) — pas d'alarme système.

15.4 — Pas de réseau au runtime, en aucune circonstance ; aucune dépendance externe ajoutée (bip WebAudio maison).

15.5 — Pas de personnalisation libre des couleurs (ni dans l'appli, ni dans le launcher) : la couleur secondaire est celle de l'identité de l'appli (cf. 1.B).

15.6 — Pas de suivi de productivité intrusif : pas de métriques envoyées nulle part, pas de gamification, pas de classements ; les données servent uniquement les conseils locaux.

## 16. Découpage en sous-parties (réalisé)

- **C1 — Fondations (réalisé #158)** : tuile cliquable, `docs/cdc-cockpit.md`, store skouar-cockpit v1→v2 + `parseCkExport` (validation) + export de sécurité avant import, logique pure v1 (33 tests), coquille (sidebar stats/nav 5 vues, tâche rapide N, export/import JSON, popover « ? »), `10-cockpit.css`, smoke.
- **C2 — Aujourd'hui & minuteurs (réalisé #159)** : §6 (4 minuteurs, pastilles du plan, fin de session bip+notif+énergie+interruptions+titre d'onglet+Espace, grenouille 🐸, reprise persistée, checklist 2 col + shutdown 🌙 + rappels 🔔 + objectifs 🎯 + CRUD).
- **C3 — Kanban (réalisé #160)** : §7 (drag & drop, réordo intra-col persisté, WIP 3, édition carte complète avec dates naturelles, tags, récurrent + spawnRecurring, sous-tâches, tris/filtres, import liste, suppression toast Annuler).
- **C4 — Matrice Eisenhower (réalisé #161)** : §8 (4 quadrants + drag).
- **C5 — Revue + Conseils (réalisé #162)** : §9 + §10 (barres 7 j, énergie, interruptions, estVsActual, Pareto, weekTrend, reviewSummary + Markdown, goalProgress, sessions éditables, nav semaines ‹›, heatmap 12 mois, adviceFor).
- **Retours utilisateur (réalisé #164)** : +4 conseils généraux (10 au total) ; checklist du jour en deux panneaux distincts (🔄 Routines / 📌 Aujourd’hui) ; encart **Énergie du jour** à 4 smileys cochable (😫→😄, persisté kv `ck:mood:<jour>`) ; le bouton « Tout effacer » devient **« 🌅 Nouvelle journée »** et efface aussi l’énergie du jour ; matrice : quadrants en panneaux teintés modernes avec pastille colorée (plus de bordure haute).
- **C6 — Transverses (réalisé #163)** : §11.C palette Ctrl+K (recherche floue `fuzzyRank`, Entrée = exécute), §11.D bruits de couleurs WebAudio brun/rose/blanc (volume réglable, coupés avec le minuteur, silencieux par défaut, persistés kv `ck:noise`), notifications locales (bouton d’autorisation + rappels au tick), raccourcis « ? » complets (Espace, N, Ctrl K, Échap). **Cockpit est complet.**

---

# Lot C7 — Agenda (calendrier dans Cockpit)

> Validé avec l'utilisateur : **pas d'appli dédiée** — l'agenda vit dans Cockpit, qui possède déjà
> des tâches avec échéance (`due`) et des rappels (`dueReminders`). Le calendrier affiche ces
> échéances + des événements ponctuels (RDV, anniversaires) qui n'appartiennent à aucun projet.

## C7.1 Périmètre

- **Nouvelle vue « 📅 Agenda »** dans la navigation sidebar de Cockpit (à côté de Aujourd'hui, Kanban, Matrice, Revue…).
- **Deux granularités** : vue **mois** (grille 7 colonnes, pastilles par jour : nombre de tâches dues + événements) et vue **semaine** (colonnes jour, blocs horaires simples 08h–20h).
- **Sources de données** :
  - tâches existantes avec `due` non nulle (toutes vues confondues, couleur = projet) ;
  - **événements ponctuels** (nouvelle table Dexie `events` : id, title, start ISO, end ISO optionnel, allDay, note, createdAt) — indépendants des projets.
- Clic sur un jour → panneau latéral « ce jour-là » listant tâches dues + événements, avec actions rapides (ouvrir la tâche, créer un événement, cocher la tâche).

## C7.2 Événements ponctuels (CRUD minimal)

- Créer par clic sur un jour/slot ou bouton « + Événement » ; formulaire empilé : titre, date, début/fin (ou « toute la journée"), note.
- Modifier/supprimer depuis le panneau du jour (menu ⋯ par événement).
- Stockage : `skouar-cockpit` **v3** (ajout table `events`), migration transparente ; inclus automatiquement dans la sauvegarde globale (APP_DB_MAP inchangé).

## C7.3 Rappels

- Un événement peut avoir `reminderMin` (5/15/30/60 min avant) → réutilise le mécanisme `dueReminders`/notifications locales existant (notification PWA si appli ouverte, bip WebAudio maison).
- Jamais d'alarme système hors appli ouverte (cohérent §15.3).

## C7.4 Hors périmètre

- Pas de récurrence complexe d'événements (les tâches récurrentes existent déjà via `spawnRecurring`) — juste « répéter chaque semaine » optionnel si trivial.
- Pas de vue jour détaillée avec drag & drop horaire avancé (C7 v1 = lecture seule des horaires, création par formulaire).
- Pas de synchro calendrier système (iCal import/export : **oui** en export .ics simple, import plus tard).
- Pas de partage/collaboration, pas de réseau (§15.2/15.4).

## C7.5 UX
- Navigation mois ‹ › + bouton « Aujourd'hui » ; raccourci clavier `A` depuis n'importe quelle vue Cockpit.
- Pastilles colorées : couleur du projet pour les tâches, accent neutre pour les événements.
- Export .ics de la vue mois (bouton dans l'en-tête de la vue).

## C7.6 Tests

- Logique pure : `agendaLogic.ts` (groupByDay, monthGrid, remindersDue) — tests unitaires dates (fuseaux, minuit).
- Store v3 + migration : test fake-indexeddb.
- Smoke jsdom : créer un événement, le voir dans le mois, supprimer.

**C7 réalisé** : vue 📅 Agenda (mois/semaine) dans Cockpit — `agendaLogic.ts` (grilles, rappels, .ics), store v3 `events` + CRUD + export/import, `AgendaView.tsx` (mois/semaine, panneau jour, formulaire événement, export .ics), raccourci `A`, rappels d'événements via le tick existant. 8 tests (`tests/cockpit-agenda-c7.test.ts`).

**C7 terminé (compléments)** : import **.ics** (`parseIcs` : VEVENT, DATE/datetime UTC/flottant, échappes, lignes repliées), **répétition hebdomadaire** (`recurWeekly` + `occurrencesOn`, rappels par occurrence `event:<id>#<jour>`, `RRULE:FREQ=WEEKLY` en export), **vue Jour** avec grille horaire 24 h et **drag & drop** des blocs pour déplacer l'événement (durée conservée). 12 tests au total dans `tests/cockpit-agenda-c7.test.ts`.
