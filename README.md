# Skouar

**Lanceur d'applications local-first** : une coque unique + des apps modulaires, installable en
PWA, utilisable **100 % hors ligne**. Aucune ressource réseau au runtime, aucune télémétrie.
Tes données restent sur ton appareil (IndexedDB + localStorage).

- PWA en ligne : https://kam-wald.github.io/skouar/ (déploiement auto à chaque push sur `main`)
- Historique v1 conservé sur la branche `archive/v1` ; la suite est reconstruite selon
  [`docs/cdc-global.md`](docs/cdc-global.md) et `AGENTS.md`.

## Les applications

| App | Tag | Statut |
| --- | --- | --- |
| Karneto 📓 | · notes & bdd | en reconstruction |
| Skrid ✍️ | · écriture | en reconstruction |
| Marge 📕 | · pdf | en place (CDC : `docs/cdc-marge.md`) — lecture, recherche Ctrl+F, 9 outils d’annotation + undo/redo, notes de page, signatures, formulaires, gestion des pages, comparaison, fiche de lecture, export/import |
| Skeud 🖼️ | · photos | en reconstruction |
| Kod 💻 | · éditeur de code | en reconstruction |
| Cockpit 🎛️ | · productivité & focus | en place (CDC : `docs/cdc-cockpit.md`) — minuteurs Pomodoro/chrono/respiration, kanban + matrice, revue + conseils, rituels, rappels, export/import JSON |
| Unvez 📐 | · unités & calcul | convertisseur en place, calculatrices/mémos à venir (`docs/cdc-unvez.md`) |
| Taol 🧮 | · tableur | en reconstruction |
| Fichorama 👢 | · fiches & notation | squelette en place (CDC : `docs/cdc-fichorama.md`) |
| Salveto 🩺 | · santé & humeur (desktop-only) | en reconstruction |
| Tres ✏️ | · dessin & moodboard | en place — croquis immédiat (crayon à pression, formes, texte, calques, undo/redo), planches d'inspiration, pistes + calques d'étude, exports PNG/SVG/PDF et paquet projet `.tres.zip` ; hors ligne |
| Tassou 🗜️ | · conversion & compression | en place — images (JPEG/PNG/WebP/BMP/GIF/SVG/HEIC/AVIF), audio (WAV/MP3), TXT/MD/HTML/CSV/JSON, PDF→images, ZIP/TAR/GZ ; hors ligne |
| Klevet 🎤 | · audio & montage | en place — ouvrir/enregistrer (micro + marqueurs), montage non destructif (couper/scinder/dupliquer/déplacer/insérer, gain, fondus, undo/redo), silences raccourcis avec aperçu A/B, séparation voix stéréo, exports WAV/MP3/extraits ZIP, paquet projet .klevet.zip ; base skouar-klevet dans la sauvegarde globale ; hors ligne |

Chaque app est reconstruite une par une, précédée de son propre CDC (voir
[`docs/cdc-global.md`](docs/cdc-global.md)).

## Tes données

- Stockage 100 % local : IndexedDB (une base par app, via Dexie) + localStorage (clés `skouar:*`).
- **Exporte régulièrement** tes données en ZIP depuis ⚙️ Réglages (avant tout import, un snapshot
  de sécurité est fait automatiquement).
- ⚠️ **Deux origines, deux stockages** : `http://localhost:5173` (développement) et la PWA déployée
  ont des stockages **séparés**. Ne conclus jamais à une perte de données sans vérifier l'origine
  ouverte.
- Le service worker ne touche jamais à tes données.

## Développement

```bash
npm ci
npm run dev        # http://localhost:5173
npm test           # vitest (logique + smoke jsdom + fake-indexeddb)
npm run typecheck  # tsc --noEmit
npm run build      # typecheck + build dans dist/
npm run icons      # régénère les icônes PWA dans public/icons
```

- CI (`.github/workflows/ci.yml`) : `npm ci` + `npm run build` + `npm test` à chaque PR et chaque
  push sur `main`. Déploiement GitHub Pages via `.github/workflows/pages.yml`.
- Conventions, règles de non-régression données (obligatoires) et notes opérationnelles :
  [`AGENTS.md`](AGENTS.md). Cahier des charges global : [`docs/cdc-global.md`](docs/cdc-global.md).
