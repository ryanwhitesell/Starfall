//! Lets browser players join by IP address. A web page cannot wait for others to connect to it, so
//! this program does: the host's browser and each guest's browser connect here (WebSocket), and
//! their messages are passed straight across. It knows nothing about the game.
//!
//! The host keeps one spare connection open at `/host`. A guest arriving at `/join` is paired with
//! it, and the host's page then opens another spare for the next guest.
use std::io::{Read, Write};
use std::net::{IpAddr, Shutdown, TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

const MAX_FRAME: u64 = 1_000_000;
const MAX_CONNECTIONS: usize = 40;

struct Conn {
    out: Mutex<TcpStream>,
    partner: Mutex<Option<Arc<Conn>>>,
}

#[derive(Default)]
struct Shared {
    waiting: Mutex<Vec<Arc<Conn>>>,
    open: AtomicUsize,
    stop: AtomicBool,
}

/// the running relay; dropping it takes no more connections
pub struct Relay {
    shared: Arc<Shared>,
}
impl Drop for Relay {
    fn drop(&mut self) {
        self.shared.stop.store(true, Ordering::Relaxed);
    }
}

pub fn start(port: u16) -> Result<Relay, String> {
    let listener = TcpListener::bind(("0.0.0.0", port)).map_err(|e| format!("Cannot use port {port}: {e}"))?;
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let shared = Arc::new(Shared::default());
    let all = shared.clone();
    std::thread::spawn(move || {
        while !all.stop.load(Ordering::Relaxed) {
            match listener.accept() {
                Ok((stream, _)) if all.open.load(Ordering::Relaxed) < MAX_CONNECTIONS => {
                    all.open.fetch_add(1, Ordering::Relaxed);
                    let shared = all.clone();
                    std::thread::spawn(move || {
                        serve(&shared, stream);
                        shared.open.fetch_sub(1, Ordering::Relaxed);
                    });
                }
                Ok(_) => {}
                Err(_) => std::thread::sleep(Duration::from_millis(40)),
            }
        }
    });
    Ok(Relay { shared })
}

/// hosting is only for a browser on this computer, not for whoever can reach the port
fn may_host(stream: &TcpStream, origin: Option<&str>) -> bool {
    let (Ok(from), Ok(to)) = (stream.peer_addr(), stream.local_addr()) else { return false };
    let here: IpAddr = from.ip();
    // and not for a web site that the same browser happens to have open
    let page = origin.is_none_or(|o| o == "null" || o.starts_with("file:") || o.starts_with("http://localhost") || o.starts_with("http://127.0.0.1"));
    (here.is_loopback() || here == to.ip()) && page
}

fn serve(shared: &Shared, mut stream: TcpStream) {
    // an accepted socket can inherit the listener's non-blocking mode
    let _ = stream.set_nonblocking(false);
    let _ = stream.set_nodelay(true);
    let _ = stream.set_read_timeout(Some(Duration::from_secs(10)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(10)));
    let mut head = Vec::new();
    let mut byte = [0u8];
    while !head.ends_with(b"\r\n\r\n") {
        if head.len() > 8000 || stream.read_exact(&mut byte).is_err() {
            return;
        }
        head.push(byte[0]);
    }
    let head = String::from_utf8_lossy(&head);
    let path = head.split_whitespace().nth(1).unwrap_or("/");
    let header = |name: &str| head.lines().filter_map(|l| l.split_once(':')).find(|(n, _)| n.eq_ignore_ascii_case(name)).map(|(_, v)| v.trim());
    let Some(key) = header("sec-websocket-key") else {
        let text = "Starfall Reach is ready for browser players.\nOpen starfall.html, choose Online multiplayer, and join with this computer's IP address.\n";
        let _ = write!(stream, "HTTP/1.1 200 OK\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{text}", text.len());
        return;
    };
    let hosting = path == "/host";
    if hosting && !may_host(&stream, header("origin")) {
        let _ = stream.write_all(b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
        return;
    }
    let answer = format!("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {}\r\n\r\n", accept_key(key));
    let Ok(out) = stream.try_clone() else { return };
    let me = Arc::new(Conn { out: Mutex::new(out), partner: Mutex::new(None) });
    let found = if hosting { None } else { shared.waiting.lock().ok().and_then(|mut w| w.pop()) };
    if let Some(host) = &found {
        if let (Ok(mut mine), Ok(mut theirs)) = (me.partner.lock(), host.partner.lock()) {
            *mine = Some(host.clone());
            *theirs = Some(me.clone());
        }
    }
    if stream.write_all(answer.as_bytes()).is_err() {
        return leave(shared, &me);
    }
    if hosting {
        if let Ok(mut w) = shared.waiting.lock() {
            w.push(me.clone());
        }
    } else if found.is_none() {
        send(&me, 0x81, br#"{"t":"refuse","why":"Nobody is hosting at that address yet."}"#);
        send(&me, 0x88, &[]);
        std::thread::sleep(Duration::from_millis(200));
        return;
    }
    let _ = stream.set_read_timeout(None);
    while let Some((first, data)) = read_frame(&mut stream) {
        match first & 0x0f {
            8 => break,
            9 => send(&me, 0x8a, &data),
            10 => {}
            _ => {
                let partner = me.partner.lock().ok().and_then(|p| p.clone());
                if let Some(other) = partner {
                    send(&other, first, &data);
                }
            }
        }
    }
    leave(shared, &me);
}

/// one side has gone: forget it and hang up on the other
fn leave(shared: &Shared, me: &Arc<Conn>) {
    if let Ok(mut w) = shared.waiting.lock() {
        w.retain(|c| !Arc::ptr_eq(c, me));
    }
    let partner = me.partner.lock().ok().and_then(|mut p| p.take());
    if let Some(other) = partner {
        if let Ok(mut theirs) = other.partner.lock() {
            *theirs = None;
        }
        if let Ok(s) = other.out.lock() {
            let _ = s.shutdown(Shutdown::Both);
        }
    }
    if let Ok(s) = me.out.lock() {
        let _ = s.shutdown(Shutdown::Both);
    }
}

/// a browser's frame: its first byte, and the payload with the mask taken off
fn read_frame(stream: &mut TcpStream) -> Option<(u8, Vec<u8>)> {
    let mut head = [0u8; 2];
    stream.read_exact(&mut head).ok()?;
    if head[1] & 0x80 == 0 {
        return None;
    }
    let mut length = u64::from(head[1] & 0x7f);
    if length == 126 {
        let mut n = [0u8; 2];
        stream.read_exact(&mut n).ok()?;
        length = u64::from(u16::from_be_bytes(n));
    } else if length == 127 {
        let mut n = [0u8; 8];
        stream.read_exact(&mut n).ok()?;
        length = u64::from_be_bytes(n);
    }
    if length > MAX_FRAME {
        return None;
    }
    let mut mask = [0u8; 4];
    stream.read_exact(&mut mask).ok()?;
    let mut data = vec![0u8; length as usize];
    stream.read_exact(&mut data).ok()?;
    for (i, b) in data.iter_mut().enumerate() {
        *b ^= mask[i % 4];
    }
    Some((head[0], data))
}

fn send(to: &Conn, first: u8, data: &[u8]) {
    let mut frame = vec![first];
    match data.len() {
        n if n < 126 => frame.push(n as u8),
        n if n < 65536 => {
            frame.push(126);
            frame.extend_from_slice(&(n as u16).to_be_bytes());
        }
        n => {
            frame.push(127);
            frame.extend_from_slice(&(n as u64).to_be_bytes());
        }
    }
    frame.extend_from_slice(data);
    if let Ok(mut s) = to.out.lock() {
        if s.write_all(&frame).is_err() {
            let _ = s.shutdown(Shutdown::Both);
        }
    }
}

/// the answer a WebSocket client checks: base64(SHA-1(its key + a fixed string))
fn accept_key(key: &str) -> String {
    const LETTERS: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let digest = sha1(format!("{key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11").as_bytes());
    let mut out = String::new();
    for chunk in digest.chunks(3) {
        let n = chunk.iter().enumerate().fold(0u32, |n, (i, &b)| n | u32::from(b) << (16 - 8 * i));
        for i in 0..4 {
            out.push(if i <= chunk.len() { LETTERS[(n >> (18 - 6 * i) & 63) as usize] as char } else { '=' });
        }
    }
    out
}

fn sha1(data: &[u8]) -> [u8; 20] {
    let mut h: [u32; 5] = [0x6745_2301, 0xEFCD_AB89, 0x98BA_DCFE, 0x1032_5476, 0xC3D2_E1F0];
    let mut message = data.to_vec();
    message.push(0x80);
    while message.len() % 64 != 56 {
        message.push(0);
    }
    message.extend_from_slice(&(data.len() as u64 * 8).to_be_bytes());
    for block in message.chunks(64) {
        let mut w = [0u32; 80];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([block[4 * i], block[4 * i + 1], block[4 * i + 2], block[4 * i + 3]]);
        }
        for i in 16..80 {
            w[i] = (w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]).rotate_left(1);
        }
        let [mut a, mut b, mut c, mut d, mut e] = h;
        for (i, &word) in w.iter().enumerate() {
            let (f, k) = match i {
                0..20 => ((b & c) | (!b & d), 0x5A82_7999),
                20..40 => (b ^ c ^ d, 0x6ED9_EBA1),
                40..60 => ((b & c) | (b & d) | (c & d), 0x8F1B_BCDC),
                _ => (b ^ c ^ d, 0xCA62_C1D6),
            };
            let next = a.rotate_left(5).wrapping_add(f).wrapping_add(e).wrapping_add(k).wrapping_add(word);
            (e, d, c, b, a) = (d, c, b.rotate_left(30), a, next);
        }
        for (total, part) in h.iter_mut().zip([a, b, c, d, e]) {
            *total = total.wrapping_add(part);
        }
    }
    let mut out = [0; 20];
    for (i, v) in h.iter().enumerate() {
        out[4 * i..4 * i + 4].copy_from_slice(&v.to_be_bytes());
    }
    out
}
