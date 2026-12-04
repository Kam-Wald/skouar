# Charte graphique v2 — Marge (lecteur PDF) « façon Adobe Acrobat Reader »

> Maquette visuelle ouvrable dans un navigateur : **`docs/charte-marge-mockup.svg`** (vue desktop 1440×900, thème sombre).

## 0. Principe (validé)

- **Sidebar commune Skouar** (gauche) = navigation de l'app uniquement (Bibliothèque, Importer des PDF, dossiers, corbeille).
- **Conteneur large à droite** = structure entièrement propre à l'app (barres, panneaux, dock flottant) ; styles cohérents via les variables du thème.

## 1. Tokens (valeurs réelles du thème Skouar)

| Token | Sombre (`:root`) | Clair (`[data-theme='light']`) | Usage |
|---|---|---|---|
| `--bg` | `#171819` | `#f6f3ed` | fond app |
| `--panel` | `#202123` | `#fdfbf7` | barres, dock, panneaux |
| `--panel-2` | `#2a2b2d` | `#ede9e2` | champs, séparateurs internes |
| `--text` | `#f4f2ee` | `#202120` | texte principal |
| `--muted` | `#b8b8b3` | `#575850` | texte secondaire |
| `--accent` | `#155b60` | `#155b60` | état actif, focus |
| `--accent-soft` | `rgba(21,91,96,.22)` | `rgba(21,91,96,.12)` | fond actif |
| `--border` | `rgba(244,242,238,.18)` | `rgba(32,33,32,.18)` | séparateurs |
| `--shadow` | `0 16px 48px rgba(0,0,0,.5)` | `0 16px 40px rgba(16,24,40,.14)` | page PDF, dock |
| zone document | `#232426` (gris neutre fixe) | `#e4e1da` | fond derrière la page |
| page PDF | `#ffffff` fixe | `#ffffff` | la page elle-même |

Règles communes : boutons tactiles **40×40 px** dans le dock, **32–36 px** dans la barre du haut ; `border-radius: 10px` (dock) / `8px` (boutons) ; icônes Lucide 18 px ; `title` partout ; `focus-visible` = `outline: 2px solid var(--accent)` ; séparateurs verticaux `1px var(--border)`.

## 2. Les 4 composants de la vue « fichier ouvert »

```
┌───────────────────────────────────────────────────────────────────────┐
│ cmdbar Skouar (Rechercher / Exporter / Aide / Réglages)  ← inchangé   │
├───────────────────────────────────────────────────────────────────────┤
│ header app : picto Marge + nom du fichier + icônes droite             │
├──────┬────────────────────────────────────────────────────────────────┤
│ rail │  BARRE D'OUTILS DOCUMENT (sticky, 44 px)                       │
│ 52px │  nav page ‹ X / N › │ zoom − % + ajuster │ vue 1p/2p ⟲⟳ ☾ ⛶ │ 🔍│
│ +    ├────────────────────────────────────────────────────────────────┤
│panneau│  zone document (gris) : page blanche centrée + ombre          │
│coul. │                                          ┌────────┐            │
└──────┴──────────────────────────────────────  │ DOCK   │ ← flottant  │
                                                  │vertical│   56px     │
                                                  └────────┘            │
   barre recherche flottante (Ctrl+F) en haut à droite de la zone document │
```

### 2.1 `.marge-toolbar` — barre d'outils au-dessus du PDF (sticky `top:0`, 44 px, fond `--panel`, bordure basse)

Groupes, séparés par `1px var(--border)` :

1. **Navigation** : `‹` `[champ page éditable]` `/ N` `›`
2. **Zoom** : `−` `[100 % ▾]` `+` | `Ajuster largeur` | `Ajuster page`
3. **Affichage** : `1 page` / `2 pages` (icônes, actif = accent-soft) | `⟲` `⟳` rotation | `☾` mode nuit | `⛶` plein écran
4. **Recherche** : `🔍` + « Ctrl+F » — ouvre la barre flottante (2.4)

### 2.2 `.marge-dock` — le dock vertical flottant façon Adobe (l'élément demandé)

Barre verticale **flottante sur le bord droit de la zone document** (desktop), ancrée à mi-hauteur, indépendante du scroll :

- Conteneur : `56 px` de large, `border-radius: 14px`, fond `--panel`, `1px var(--border)`, `box-shadow: var(--shadow)`, `z-index` sous les popovers.
- **8 outils principaux en boutons 40×40** : surligner, souligner, barrer, texte, commentaire, dessin, tampon, signature, gomme (sélection unique, comme Adobe).
- Bouton actif : fond `--accent-soft` + bordure `--accent` + icône `--text`.
- Séparateur, puis **pastille de couleur active** (ouvre le choix de couleur en popover à côté du dock).
- Au survol du dock : étiquette de l'outil à gauche du bouton (tooltip enrichi).
- Options contextuelles (taille de texte, tampon choisi, taille de signature) : **popover ancré au dock**, pas dans la sidebar.
- **Tablette/mobile (< 1024 px)** : le dock devient une **barre horizontale flottante en bas** de la zone document (mêmes boutons, scroll horizontal si besoin).

### 2.3 `.marge-rail` + panneau coulissant — la sidebar en vue document

La sidebar Skouar de Marge devient un **rail d'icônes vertical** (dans le panneau latéral) ; chaque icône ouvre un panneau coulissant :

🖼 Vignettes (miniatures cliquables → aller à la page) · 🔖 Signets/plan · 📝 Note de la page courante · 🗂 Gestion des pages · 🔤 OCR · ✍️ Signatures enregistrées

Aucun outil d'annotation/zoom/navigation ici. Exports (PDF original/aplati, PNG, JSON, fiche de lecture) = barre commune **Exporter** (déjà câblé via `skouar:cmd:marge`).

### 2.4 `.marge-searchbar` — recherche flottante

Ctrl+F / bouton 🔍 → barre flottante **en haut à droite au-dessus du document** (comme Adobe) : champ, `‹ résultats ›`, compteur `2/5`, fermeture `✕`. Fond `--panel`, bordure `--accent` quand ouverte, ombre.

## 3. États des boutons (tous composants)

| État | Style |
|---|---|
| défaut | fond transparent, icône `--muted`, bordure transparente |
| survol | fond `--panel-2` (ou `--accent-soft` léger), icône `--text` |
| actif/sélectionné | fond `--accent-soft`, bordure `1.5px var(--accent)`, icône `--text` |
| désactivé | opacité `.45`, `cursor: default` |
| focus clavier | `outline: 2px solid var(--accent)`, `outline-offset: 2px` |

## 4. Wireframes par état

### 4.1 Desktop — document ouvert (référence, voir le SVG)
Toolbar sticky pleine largeur du conteneur ; dock flottant à droite ; rail à gauche avec panneau « Vignettes » ouvert.

### 4.2 Outil actif (ex. surligner) + popover couleur
Dock : bouton surligner en état actif ; popover à gauche du dock avec la grille de pastilles (8 couleurs, pastille active cerclée accent) ; la couleur s'applique au prochain tracé.

### 4.3 Recherche ouverte (Ctrl+F)
Barre flottante top-right de la zone document ; surlignage des occurrences dans les pages (existant) ; `Échap` ferme et rend le focus au document.

### 4.4 Mobile < 640 px
- Toolbar en **2 lignes** : ligne 1 nav/zoom/vue, ligne 2 scrollable horizontalement.
- Dock vertical → **barre horizontale flottante en bas** de la zone document.
- Rail → la sidebar passe en overlay plein écran (comportement existant de la sidebar commune).

## 5. Ce qui ne change pas

- Zone document (fond gris, page blanche + ombre, gap 18 px, mode 2 pages, mode nuit par inversion).
- Vue Bibliothèque (cartes, dossiers, fusion, comparaison).
- Barre commune Skouar (cmdbar, Exporter, Aide, Réglages) et pied d'état.

## 6. Lots de réalisation

- **M1** — `.marge-toolbar` (nav, zoom, affichage, recherche) + `.marge-searchbar` flottante ; sortie de ces blocs de la sidebar. Tests jsdom.
- **M2** — `.marge-dock` vertical flottant (8 outils + couleur + popovers d'options) + undo/redo dans la toolbar. Tests jsdom.
- **M3** — `.marge-rail` à icônes + panneaux coulissants (vignettes cliquables, signets, notes, pages, OCR, signatures). Tests jsdom.
- **M4** — Responsive (dock → barre basse, toolbar 2 lignes) + recette jour/nuit + clavier.
