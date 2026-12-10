# Schnelles Deployment mit fertigem Image


> Hinweis: Seit das Repository in `LT4-Docs_a_Docmost-Fork` umbenannt wurde, heißen die Images `ghcr.io/lolotron4/lt4-docs_a_docmost-fork:<branch>`. Das alte Image `ghcr.io/lolotron4/docmost-lt4-fork` bekommt keine Updates mehr; ein fest eingetragenes `LT4_IMAGE` muss umgestellt werden.

Standardmäßig baut Portainer bei jedem "Pull and redeploy" das komplette Image auf dem
Server. Das dauert lange und bricht hinter einem Reverse-Proxy oft mit 504 ab.

Schneller: GitHub baut das Image bei jedem Push (Workflow `.github/workflows/lt4-image.yml`)
und legt es in der GitHub Container Registry ab. Portainer lädt es dann nur noch herunter.

## Image-Namen

`ghcr.io/lolotron4/lt4-docs_a_docmost-fork:<branch>`. Im Branchnamen wird `/` zu `-`:

| Branch          | Image                                              |
|-----------------|----------------------------------------------------|
| `main`          | `ghcr.io/lolotron4/lt4-docs_a_docmost-fork:main`          |
| `lt4/themes`    | `ghcr.io/lolotron4/lt4-docs_a_docmost-fork:lt4-themes`    |

Der Build ist fertig, wenn unter GitHub → Actions → "LT4 Image" ein grüner Haken steht
(ca. 10 Minuten beim ersten Mal, danach schneller dank Cache).

## Einmalig einrichten

1. **Paket öffentlich machen** (nur einmal nötig): GitHub → Profil → Packages →
   `docmost-lt4-fork` → Package settings → Change visibility → Public.
   Alternativ in Portainer unter Registries die `ghcr.io` mit einem GitHub-Token
   (Recht `read:packages`) hinterlegen.
2. In Portainer im Stack unter **Environment variables** ergänzen:
   - `LT4_IMAGE` = `ghcr.io/lolotron4/lt4-docs_a_docmost-fork:main`
   - `LT4_PULL_POLICY` = `always`
3. **Pull and redeploy**. Ab jetzt wird nichts mehr auf dem Server gebaut.

## Einen anderen Branch testen

Branch-Referenz im Stack umstellen **und** `LT4_IMAGE` auf den passenden Tag setzen
(z. B. `...:lt4-themes`), warten bis der Build auf GitHub grün ist, dann "Pull and redeploy".

## Standard seit LT4 v1.2.0

Die Compose-Datei enthält kein `build:` mehr beim App-Dienst, weil Portainer bei
Git-Stacks sonst immer auf dem Server baut. Ohne Variablen wird
`ghcr.io/lolotron4/lt4-docs_a_docmost-fork:main` geladen.

## Doch auf dem Server bauen

Im Stack setzen: `COMPOSE_PROFILES=local-build`, `LT4_IMAGE=docmost-lt4:local`,
`LT4_PULL_POLICY=never`. Dann baut der Hilfsdienst `docmost-build` das Image.

## Bilder lassen sich nicht hochladen ("Error uploading file to drive")

Docmost läuft im Container als Benutzer `node` (UID 1000). Der Dateiordner
`DATA_DIR/docmost` ist per Bind-Mount eingebunden, es gelten also die Rechte des
Ordners auf dem Host. Hat Docker den Ordner beim ersten Start selbst angelegt (als
`root`) oder wurden Dateien per `sudo cp` hineinkopiert, darf die App dort nicht
schreiben, und jeder Upload scheitert.

Seit LT4 v1.14.1 behebt das der Dienst `storage-permissions` im Stack bei jedem Start
selbst. Zusätzlich meldet die App beim Hochfahren im Log
`Dateispeicher ... ist NICHT beschreibbar`, und beim Upload steht die echte Ursache
(z. B. `EACCES: permission denied`) im Log.

Der Dateiordner lässt sich per Variable verlegen: `LT4_STORAGE_DIR` (Standard
`DATA_DIR/docmost`). Beide Dienste nutzen denselben Wert, die Rechte werden also
auch für einen verlegten Ordner gesetzt.

Von Hand prüfen und beheben:

```
docker exec <app-container> sh -c 'id; ls -ld /app/data/storage; touch /app/data/storage/.probe && echo SCHREIBEN_OK'
sudo chown -R 1000:1000 <DATA_DIR>/docmost
```
