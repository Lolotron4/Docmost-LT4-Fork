// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
//! Push-Benachrichtigungen von LT4-Servern für die Client-App.
//!
//! Die App wird im Web unter Einstellungen > Einstellungen > Push-Benachrichtigungen
//! per Kopplungscode mit einem Konto verbunden und bekommt dafür ein Gerätetoken.
//! Das Token darf nur neue Benachrichtigungen abholen (kein Zugriff auf Seiten).
//! Ein Hintergrund-Thread fragt alle gekoppelten Server regelmäßig ab
//! (/api/lt4-push/app/poll) und zeigt neue Meldungen als System-Benachrichtigung.
//!
//! Die Tokens liegen bewusst außerhalb des verschlüsselten Tresors (push.json im
//! App-Datenordner), damit Meldungen auch bei gesperrter App ankommen.

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};
use tauri_plugin_notification::NotificationExt;

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct PushServer {
    pub id: String,
    pub url: String,
    #[serde(default)]
    pub token: String,
    #[serde(default)]
    pub label: String,
    #[serde(default)]
    pub user_name: Option<String>,
    #[serde(default)]
    pub workspace_name: Option<String>,
    #[serde(default = "yes")]
    pub enabled: bool,
    /// Letzter Fehler beim Abholen (z. B. "Gerät nicht mehr gekoppelt")
    #[serde(default)]
    pub last_error: Option<String>,
    /// Zeitpunkt (Unix-Sekunden) des letzten erfolgreichen Abholens
    #[serde(default)]
    pub last_ok: u64,
}

fn yes() -> bool {
    true
}

/// Sicht für die Oberfläche (ohne Token).
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct PushServerView {
    pub id: String,
    pub url: String,
    pub label: String,
    pub user_name: Option<String>,
    pub workspace_name: Option<String>,
    pub enabled: bool,
    pub last_error: Option<String>,
    pub last_ok: u64,
}

impl From<&PushServer> for PushServerView {
    fn from(s: &PushServer) -> Self {
        PushServerView {
            id: s.id.clone(),
            url: s.url.clone(),
            label: s.label.clone(),
            user_name: s.user_name.clone(),
            workspace_name: s.workspace_name.clone(),
            enabled: s.enabled,
            last_error: s.last_error.clone(),
            last_ok: s.last_ok,
        }
    }
}

#[derive(Serialize, Deserialize, Default)]
struct PushFile {
    #[serde(default)]
    servers: Vec<PushServer>,
}

#[derive(Default)]
pub struct PushState {
    lock: Mutex<()>,
    /// Sofort abholen (z. B. nach dem Koppeln oder "Jetzt abrufen")
    pub wake: Mutex<bool>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PairResponse {
    token: String,
    user_name: Option<String>,
    workspace_name: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PushMessage {
    #[allow(dead_code)]
    pub id: String,
    pub title: String,
    pub body: String,
    #[allow(dead_code)]
    pub url: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PollResponse {
    messages: Vec<PushMessage>,
    poll_seconds: Option<u64>,
}

fn file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app.path().app_data_dir().map_err(|e| e.to_string())?;
    Ok(base.join("push.json"))
}

fn load(app: &AppHandle) -> PushFile {
    file_path(app)
        .ok()
        .and_then(|p| fs::read(p).ok())
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default()
}

fn save(app: &AppHandle, f: &PushFile) -> Result<(), String> {
    let path = file_path(app)?;
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, serde_json::to_vec_pretty(f).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())?;
    fs::rename(&tmp, &path).map_err(|e| e.to_string())
}

fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn agent() -> ureq::Agent {
    ureq::AgentBuilder::new()
        .timeout(Duration::from_secs(15))
        .try_proxy_from_env(true)
        .user_agent(concat!("LT4-Docs-Client/", env!("CARGO_PKG_VERSION")))
        .build()
}

/// Server-Adresse prüfen und vereinheitlichen (nur http/https, ohne Pfad).
pub fn normalize_url(input: &str) -> Result<String, String> {
    let mut v = input.trim().to_string();
    if v.contains("://") && !v.starts_with("http://") && !v.starts_with("https://") {
        return Err("Nur http(s)-Adressen sind erlaubt.".into());
    }
    if !v.starts_with("http://") && !v.starts_with("https://") {
        v = format!("https://{}", v);
    }
    let parsed: tauri::Url = v.parse().map_err(|_| "Ungültige Adresse".to_string())?;
    let host = parsed.host_str().ok_or_else(|| "Ungültige Adresse".to_string())?;
    let port = parsed.port().map(|p| format!(":{}", p)).unwrap_or_default();
    Ok(format!("{}://{}{}", parsed.scheme(), host, port))
}

fn error_text(err: ureq::Error) -> String {
    match err {
        ureq::Error::Status(code, resp) => {
            let msg = resp
                .into_json::<serde_json::Value>()
                .ok()
                .and_then(|v| v.get("message").and_then(|m| m.as_str()).map(String::from));
            match (code, msg) {
                (_, Some(m)) => m,
                (404, None) => "Dieser Server kennt keine Push-Benachrichtigungen (LT4-Docs ab v1.28.0 nötig).".into(),
                (c, None) => format!("Server antwortet mit Fehler {}", c),
            }
        }
        ureq::Error::Transport(t) => format!("Server nicht erreichbar: {}", t),
    }
}

pub fn list(app: &AppHandle, state: &PushState) -> Vec<PushServerView> {
    let _g = state.lock.lock();
    load(app).servers.iter().map(PushServerView::from).collect()
}

pub fn pair(app: &AppHandle, state: &PushState, url: &str, code: &str, label: &str) -> Result<PushServerView, String> {
    let url = normalize_url(url)?;
    let resp: PairResponse = agent()
        .post(&format!("{}/api/lt4-push/app/pair", url))
        .send_json(serde_json::json!({ "code": code, "label": label }))
        .map_err(error_text)?
        .into_json()
        .map_err(|e| e.to_string())?;
    let _g = state.lock.lock();
    let mut f = load(app);
    let entry = PushServer {
        id: format!("{:x}", rand::random::<u64>()),
        url,
        token: resp.token,
        label: label.to_string(),
        user_name: resp.user_name,
        workspace_name: resp.workspace_name,
        enabled: true,
        last_error: None,
        last_ok: now(),
    };
    let view = PushServerView::from(&entry);
    f.servers.push(entry);
    save(app, &f)?;
    if let Ok(mut w) = state.wake.lock() {
        *w = true;
    }
    Ok(view)
}

pub fn unpair(app: &AppHandle, state: &PushState, id: &str) -> Result<(), String> {
    let _g = state.lock.lock();
    let mut f = load(app);
    if let Some(s) = f.servers.iter().find(|s| s.id == id) {
        // Beim Server abmelden (Fehler egal, lokal wird trotzdem gelöscht)
        let _ = agent()
            .post(&format!("{}/api/lt4-push/app/unpair", s.url))
            .set("Authorization", &format!("Bearer {}", s.token))
            .send_string("");
    }
    f.servers.retain(|s| s.id != id);
    save(app, &f)
}

pub fn set_enabled(app: &AppHandle, state: &PushState, id: &str, enabled: bool) -> Result<(), String> {
    let _g = state.lock.lock();
    let mut f = load(app);
    for s in f.servers.iter_mut().filter(|s| s.id == id) {
        s.enabled = enabled;
    }
    save(app, &f)
}

fn notify(app: &AppHandle, title: &str, body: &str) {
    let _ = app.notification().builder().title(title).body(body).show();
}

/// Alle aktiven Server einmal abfragen. Liefert die kleinste vom Server gewünschte Wartezeit.
pub fn poll_all(app: &AppHandle, state: &PushState) -> u64 {
    let servers: Vec<PushServer> = {
        let _g = state.lock.lock();
        load(app).servers.into_iter().filter(|s| s.enabled && !s.token.is_empty()).collect()
    };
    let mut wait = 30u64;
    let mut results: Vec<(String, Result<(), String>)> = Vec::new();
    for s in servers {
        let res = agent()
            .post(&format!("{}/api/lt4-push/app/poll", s.url))
            .set("Authorization", &format!("Bearer {}", s.token))
            .send_string("");
        match res {
            Ok(r) => match r.into_json::<PollResponse>() {
                Ok(p) => {
                    if let Some(sec) = p.poll_seconds {
                        wait = wait.min(sec.clamp(10, 600));
                    }
                    for m in p.messages {
                        notify(app, &m.title, &m.body);
                    }
                    results.push((s.id.clone(), Ok(())));
                }
                Err(e) => results.push((s.id.clone(), Err(e.to_string()))),
            },
            Err(e) => results.push((s.id.clone(), Err(error_text(e)))),
        }
    }
    if !results.is_empty() {
        let _g = state.lock.lock();
        let mut f = load(app);
        for (id, r) in results {
            if let Some(s) = f.servers.iter_mut().find(|s| s.id == id) {
                match r {
                    Ok(()) => {
                        s.last_error = None;
                        s.last_ok = now();
                    }
                    Err(e) => s.last_error = Some(e),
                }
            }
        }
        let _ = save(app, &f);
    }
    wait
}

/// Startet den Hintergrund-Thread, der die Server regelmäßig abfragt.
pub fn start(app: AppHandle) {
    std::thread::spawn(move || {
        // Kurz warten, bis die App gestartet ist
        std::thread::sleep(Duration::from_secs(3));
        loop {
            let wait = {
                let state = app.state::<PushState>();
                poll_all(&app, &state)
            };
            let until = Instant::now() + Duration::from_secs(wait);
            while Instant::now() < until {
                std::thread::sleep(Duration::from_millis(500));
                let state = app.state::<PushState>();
                let woke = state.wake.lock().map(|mut w| std::mem::replace(&mut *w, false)).unwrap_or(false);
                if woke {
                    break;
                }
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalisiert_adressen() {
        assert_eq!(normalize_url("docs.example.de").unwrap(), "https://docs.example.de");
        assert_eq!(normalize_url("http://10.0.0.5:3000/s/abc").unwrap(), "http://10.0.0.5:3000");
        assert!(normalize_url("ftp://x").is_err());
        assert!(normalize_url("").is_err());
    }
}
