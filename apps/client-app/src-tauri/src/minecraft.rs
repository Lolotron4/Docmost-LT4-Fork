// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
//! Minecraft Server List Ping direkt aus der App (ohne LT4-Server):
//! Java (TCP, Status + Ping) und Bedrock (UDP, Unconnected Ping).
//! Ausgewertet wird die Antwort in TypeScript (gemeinsam mit der Web-Version),
//! hier kommt nur der rohe Text zurück. SRV-Einträge werden nicht gesucht.

use serde::Serialize;
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream, ToSocketAddrs, UdpSocket};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const TIMEOUT: Duration = Duration::from_secs(5);
const MAX_LEN: usize = 256 * 1024;
const MAGIC: [u8; 16] = [
    0x00, 0xff, 0xff, 0x00, 0xfe, 0xfe, 0xfe, 0xfe, 0xfd, 0xfd, 0xfd, 0xfd, 0x12, 0x34, 0x56, 0x78,
];

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McRaw {
    /// Status-JSON (Java) bzw. Pong-Text (Bedrock)
    pub text: String,
    pub latency_ms: Option<u64>,
    pub port: u16,
}

/// Fehler als Code, wie ihn die Oberfläche kennt (refused, timeout, …).
type McResult<T> = Result<T, String>;

fn resolve(host: &str, port: u16) -> McResult<SocketAddr> {
    let addrs: Vec<SocketAddr> = (host, port)
        .to_socket_addrs()
        .map_err(|_| "not_found".to_string())?
        .collect();
    addrs
        .iter()
        .find(|a| a.is_ipv4())
        .or_else(|| addrs.first())
        .copied()
        .ok_or_else(|| "not_found".to_string())
}

fn io_code(e: &std::io::Error) -> String {
    match e.kind() {
        std::io::ErrorKind::TimedOut | std::io::ErrorKind::WouldBlock => "timeout".into(),
        _ => "refused".into(),
    }
}

fn write_varint(out: &mut Vec<u8>, value: i32) {
    let mut v = value as u32;
    loop {
        let mut b = (v & 0x7f) as u8;
        v >>= 7;
        if v != 0 {
            b |= 0x80;
        }
        out.push(b);
        if v == 0 {
            break;
        }
    }
}

fn read_varint(r: &mut impl Read) -> McResult<i32> {
    let mut value: u32 = 0;
    for i in 0..5 {
        let mut b = [0u8; 1];
        r.read_exact(&mut b).map_err(|e| io_code(&e))?;
        value |= ((b[0] & 0x7f) as u32) << (7 * i);
        if b[0] & 0x80 == 0 {
            return Ok(value as i32);
        }
    }
    Err("protocol".into())
}

fn varint_in(buf: &[u8], pos: &mut usize) -> McResult<i32> {
    let mut value: u32 = 0;
    for i in 0..5 {
        let b = *buf.get(*pos).ok_or("protocol")?;
        *pos += 1;
        value |= ((b & 0x7f) as u32) << (7 * i);
        if b & 0x80 == 0 {
            return Ok(value as i32);
        }
    }
    Err("protocol".into())
}

fn packet(id: i32, body: &[u8]) -> Vec<u8> {
    let mut inner = Vec::new();
    write_varint(&mut inner, id);
    inner.extend_from_slice(body);
    let mut out = Vec::new();
    write_varint(&mut out, inner.len() as i32);
    out.extend(inner);
    out
}

fn read_packet(stream: &mut TcpStream) -> McResult<(i32, Vec<u8>)> {
    let len = read_varint(stream)?;
    if len < 1 || len as usize > MAX_LEN {
        return Err("protocol".into());
    }
    let mut buf = vec![0u8; len as usize];
    stream.read_exact(&mut buf).map_err(|e| io_code(&e))?;
    let mut pos = 0;
    let id = varint_in(&buf, &mut pos)?;
    Ok((id, buf[pos..].to_vec()))
}

pub fn ping_java(host: &str, port: u16) -> McResult<McRaw> {
    let addr = resolve(host, port)?;
    let mut stream = TcpStream::connect_timeout(&addr, TIMEOUT).map_err(|e| io_code(&e))?;
    stream.set_read_timeout(Some(TIMEOUT)).ok();
    stream.set_write_timeout(Some(TIMEOUT)).ok();

    let mut hs = Vec::new();
    write_varint(&mut hs, -1);
    write_varint(&mut hs, host.len() as i32);
    hs.extend_from_slice(host.as_bytes());
    hs.extend_from_slice(&port.to_be_bytes());
    write_varint(&mut hs, 1);
    let mut out = packet(0x00, &hs);
    out.extend(packet(0x00, &[]));
    let sent = Instant::now();
    stream.write_all(&out).map_err(|e| io_code(&e))?;

    let (id, body) = read_packet(&mut stream)?;
    if id != 0 {
        return Err("protocol".into());
    }
    let status_ms = sent.elapsed().as_millis() as u64;
    let mut pos = 0;
    let len = varint_in(&body, &mut pos)?;
    let end = pos + len.max(0) as usize;
    if end > body.len() {
        return Err("protocol".into());
    }
    let text = String::from_utf8_lossy(&body[pos..end]).to_string();

    // Ping/Pong für die Latenz; schlägt er fehl, zählt die Status-Antwortzeit.
    let ping_start = Instant::now();
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0);
    let latency = match stream
        .write_all(&packet(0x01, &now.to_be_bytes()))
        .ok()
        .and_then(|_| read_packet(&mut stream).ok())
    {
        Some((1, _)) => ping_start.elapsed().as_millis() as u64,
        _ => status_ms,
    };
    Ok(McRaw { text, latency_ms: Some(latency), port })
}

pub fn ping_bedrock(host: &str, port: u16) -> McResult<McRaw> {
    let addr = resolve(host, port)?;
    let bind = if addr.is_ipv4() { "0.0.0.0:0" } else { "[::]:0" };
    let socket = UdpSocket::bind(bind).map_err(|e| io_code(&e))?;
    socket.set_read_timeout(Some(Duration::from_millis(1500))).ok();
    let mut pkt = vec![0x01u8];
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0);
    pkt.extend_from_slice(&now.to_be_bytes());
    pkt.extend_from_slice(&MAGIC);
    pkt.extend_from_slice(&(now as u64 ^ 0x4c54_3444_6f63_7300).to_be_bytes());

    let start = Instant::now();
    let mut buf = [0u8; 4096];
    for _ in 0..3 {
        socket.send_to(&pkt, addr).map_err(|e| io_code(&e))?;
        while let Ok((n, from)) = socket.recv_from(&mut buf) {
            if from.port() != port || n < 35 || buf[0] != 0x1c || buf[17..33] != MAGIC {
                continue;
            }
            let len = u16::from_be_bytes([buf[33], buf[34]]) as usize;
            if 35 + len > n {
                return Err("protocol".into());
            }
            let text = String::from_utf8_lossy(&buf[35..35 + len]).to_string();
            return Ok(McRaw { text, latency_ms: Some(start.elapsed().as_millis() as u64), port });
        }
        if start.elapsed() > TIMEOUT {
            break;
        }
    }
    Err("timeout".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn varint_roundtrip() {
        for n in [0, 1, 127, 128, 300, 25565, i32::MAX, -1] {
            let mut v = Vec::new();
            write_varint(&mut v, n);
            let mut pos = 0;
            assert_eq!(varint_in(&v, &mut pos).unwrap(), n);
        }
    }

    #[test]
    fn closed_port_is_refused() {
        let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        drop(l);
        assert_eq!(ping_java("127.0.0.1", port).err().unwrap(), "refused");
    }
}

#[cfg(test)]
mod fake {
    use super::*;
    #[test]
    fn java_and_bedrock_fake() {
        let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        std::thread::spawn(move || {
            let (mut s, _) = l.accept().unwrap();
            let (_id, _hs) = read_packet(&mut s).unwrap();
            let (_id2, _) = read_packet(&mut s).unwrap();
            let json = br#"{"version":{"name":"1.21","protocol":767},"players":{"online":0,"max":5},"description":"Hi"}"#;
            let mut body = Vec::new();
            write_varint(&mut body, json.len() as i32);
            body.extend_from_slice(json);
            s.write_all(&packet(0, &body)).unwrap();
            let (_pid, p) = read_packet(&mut s).unwrap();
            s.write_all(&packet(1, &p)).unwrap();
        });
        let r = ping_java("127.0.0.1", port).unwrap();
        assert!(r.text.contains("1.21"));
        let u = UdpSocket::bind("127.0.0.1:0").unwrap();
        let up = u.local_addr().unwrap().port();
        std::thread::spawn(move || {
            let mut b = [0u8; 100];
            let (_n, from) = u.recv_from(&mut b).unwrap();
            let t = b"MCPE;Hallo;766;1.21.50;1;10;1;Welt;Survival;";
            let mut o = vec![0x1c];
            o.extend_from_slice(&b[1..9]);
            o.extend_from_slice(&[0u8; 8]);
            o.extend_from_slice(&MAGIC);
            o.extend_from_slice(&(t.len() as u16).to_be_bytes());
            o.extend_from_slice(t);
            u.send_to(&o, from).unwrap();
        });
        let r = ping_bedrock("127.0.0.1", up).unwrap();
        assert!(r.text.starts_with("MCPE;Hallo"));
    }
}
