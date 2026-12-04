# CDC Trameflash — atelier vidéo local-first de Skouar

Nom définitif : **Trameflash**, id `trameflash`, route `/app/trameflash`.
Description launcher : « Monte tes vidéos, ajoute du son et crée tes sous-titres. »

## Positionnement

Atelier vidéo pour tutoriels, démos, souvenirs et formats courts (720p/1080p, 16:9 / 9:16 / 1:1).
Parcours : créer un projet → déposer des médias → assembler/couper → musique + voix + titre → aperçu →
exporter une vidéo locale → rouvrir le projet plus tard.

## Décisions V0 (prototype de faisabilité) — mesurées/documentées

- **Moteur de rendu** : aucun nouveau dépendance. Rendu par **canvas 2D + `captureStream`** et
  encodage par **`MediaRecorder`** (WebM VP9/VP8+Opus, MP4/H.264 quand le navigateur le supporte),
  mixage audio par **WebAudio** (`MediaStreamDestination`). Tout est local, annulable, avec progression.
  *Alternative évaluée et écartée en V0* : ffmpeg.wasm (poids ~30 Mo, à réévaluer en V3 avec mesures).
- **Stockage** : métadonnées + montage en Dexie (`skouar-trameflash`, dans `APP_DB_MAP` → sauvegarde
  globale automatique) ; **médias en Blob dans IndexedDB** (table `media`), une seule source réutilisée
  par plusieurs clips. Quota/OPFS à évaluer en V1.
- **Formats d'export V0** : détection réelle via `MediaRecorder.isTypeSupported` ; MP4/H.264 privilégié,
  sinon WebM. Affiché dans le bouton d'export.
- **Aperçu V0** : lecture du clip courant (`<video>`/`<img>`) + titres superposés + pistes audio,
  tête de lecture déplaçable ; le rendu final passe par le canvas à la résolution du projet.
- **Non fait en V0** (mesuré comme risqué) : encodage H.264 garanti cross-browser, 4K, projets longs.

## Lots prévus

- **V0 (ce lot)** : scaffold (registre, route, base, icône), accueil + projets récents, import médias
  (sonde durée/résolution), timeline (ajouter/déplacer/couper/supprimer avec ou sans « ripple »),
  piste audio (volume, fondus), titres, aperçu, export local annulable, réouverture projet. Tests modèle + store.
- **V1** : cadre Skouar complet (recherche projet, export vs sauvegarde explicites), sauvegarde portable
  `.trameflash.zip` (médias inclus), transitions (fondu enchaîné/noir), voix off micro, corrections d'image,
  filtres sobres, parcours d'erreurs (import, quota, export annulé).
- **V2** : sous-titres piste + .srt, nettoyage des silences, variantes courtes (9:16), flou/zoom/incrustation,
  réglages en lot, ducking musique sous la voix.
- **V3** : passerelles Tres/Klevet/Skeud (« Envoyer vers Trameflash »), styles réutilisables, vitesse,
  repères musicaux, transcription locale facultative (poids affiché, suppression possible).

## Vérifications navigateur (à chaque lot)

Prototype complet import → aperçu → montage → export sur ordinateur + iPhone + Android ; mode avion ;
thèmes jour/nuit ; tactile. Résultats consignés dans la PR du lot.

**V1a réalisé** : paquet portable `.trameflash.zip` (project.json + médias, format `skouar-trameflash` v1, validation stricte à l'import, réimport avec nouveaux ids, taille estimée affichée), recherche de projets en accueil, « Exporter » (vidéo) vs « Sauvegarder (.zip) » distincts, messages d'erreur explicites (archive illisible, média manquant).

**V1b1 réalisé** : réglages d'image par clip (luminosité/contraste/saturation/température), 5 filtres sobres avec intensité (`fxToCssFilter`, appliqués en aperçu CSS et au rendu canvas), « Appliquer à tous les clips » + remise à zéro, transitions **fondu enchaîné** et **fondu au noir** en sortie de clip (durée clampée par `maxTransitionOut`, marqueur en timeline, rendues dans l'export).

**V1b2 réalisé** : voix off au micro (`RecorderPanel`) — autorisation explicite, état d'enregistrement avec durée, aperçu audio, « Garder » (ajout piste audio à la position de lecture) ou « Recommencer », libération du micro à la fermeture.

**V2a réalisé** : piste sous-titres dédiée (ajout à la tête de lecture, saisie/correction/durée dans l'inspecteur, blocs en timeline), import/export **.srt** tolérant (`exportSrt`/`parseSrt`), aperçu superposé, **incrustation à l'export** (case « Incruster les sous-titres », rendue frame par frame en bas de cadre), ripple des suppressions décale aussi les sous-titres.

**V2b réalisé** : `silences.ts` — `detectSilences` (RMS 50 ms, seuil dB + durée min réglables, fusion des pauses < 0.15 s) sur buffer décodé hors ligne ; `SilencePanel` (zones listées, garder/exclure individuellement, écoute de chaque zone, « Appliquer les coupes ») ; `applySilenceCut` découpe la piste en segments conservés et **décale toute la suite (clips, titres, sous-titres) = synchro préservée**, annulable 30 s.

**V2c-e réalisé** : variantes courtes (`createVariant`, `parentId`, médias partagés sans duplication, suppression du parent qui conserve les médias tant qu'une variante existe, lien « voir le montage d'origine »), **zoom sur zone** (crop x/y/l/h par clip, aperçu + rendu) et **flou local** (région pixellisée/adoucie au rendu, intensité réglable), **ducking** (rôle musique/voix sur les pistes, voix off = voice, baisse ×0.25 pendant la voix en aperçu et en export via automation WebAudio).

**V3a réalisé** : passerelles « Envoyer vers Trameflash 🎬 » — `src/shared/handoff.ts` (boîte de réception localStorage, dataURL avec garde-fou ~2,2 Mo, repli téléchargement pour les gros fichiers) ; boutons dans **Tres** (croquis SVG), **Skeud** (par image) et **Klevet** (export WAV) ; **boîte de réception** en accueil Trameflash qui importe le média dans le projet « Reçus de Skouar » et l'ouvre.

**V3b/V3c en cours** : styles de titres réutilisables, vitesse (ralenti/accéléré), arrêt sur image ; évaluation transcription locale.

**V3b réalisé** : styles de titres réutilisables (kv `tf:titleStyles`, « Enregistrer comme style » / « Appliquer un style » dans l'inspecteur), **vitesse par clip** (×0,5 / ×1 / ×2 via `sourcePos` au rendu et `playbackRate` en aperçu — le son de la vidéo source n'étant pas ré-échantillonné, la hauteur de la voix change en accéléré : documenté), **arrêt sur image** (capture de la frame à la tête de lecture → image PNG en bibliothèque + clip ajouté).

**V3c — transcription locale : évaluée et non retenue en l'état.** Un modèle de speech-to-text local (type whisper.wasm) représente plusieurs dizaines à plus de 100 Mo et un temps de calcul conséquent sur mobile ; incompatible avec la cible « léger, hors ligne, rapide » de Skouar. Les sous-titres restent manuels ou importés (.srt, V2a). Réévaluation possible si un modèle < 20 Mo de qualité suffisante est identifié.

**Limitation connue documentée** : le rendu V0/V1 n'inclut pas le son des vidéos sources (seules les pistes audio dédiées sont mixées) — à traiter en priorité si le montage avec son d'origine est demandé.
