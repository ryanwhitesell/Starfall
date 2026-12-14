//! Player-to-player connections over UDP: reliable, ordered messages, and a way through home
//! routers without opening ports.
//!
//! A router lets a reply in only after something has gone out to that address. So for a match over
//! the internet both sides send first: the guest calls the host, and the host, given the guest's
//! address, sends a few packets back. That opens both routers ("hole punching"). A public STUN
//! server is asked what our address looks like from outside; it is told nothing about the game.
use std::collections::{BTreeMap, VecDeque};
use std::net::{IpAddr, SocketAddr, ToSocketAddrs, UdpSocket};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::mpsc::{channel, Receiver, Sender, TryRecvError};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

const MAGIC: [u8; 2] = *b"SF";
const SYN: u8 = 1;
const SYNACK: u8 = 2;
const DATA: u8 = 3;
const ACK: u8 = 4;
const PING: u8 = 5;
const BYE: u8 = 6;
const PUNCH: u8 = 7;

/// payload of one packet, small enough to cross any network without being split up
const CHUNK: usize = 1100;
const WINDOW: usize = 96;
const RESEND: Duration = Duration::from_millis(160);
const SILENCE: Duration = Duration::from_secs(12);
const CALLING: Duration = Duration::from_secs(120);
const MAX_MESSAGE: usize = 2_000_000;
const MAX_LINKS: usize = 16;
const STUN: &str = "stun.l.google.com:19302";

/// percentage of outgoing packets thrown away, so the self test can prove that loss is survived
pub static LOSS: AtomicU32 = AtomicU32::new(0);

/// one connection, as the game sees it
pub struct Link {
    pub send: Sender<String>,
    /// `None` means the other side has gone
    pub receive: Receiver<Option<String>>,
}

/// what others can reach this computer at
#[derive(Clone, Default)]
pub struct Addresses {
    pub local: String,
    pub public: Option<String>,
}

enum Control {
    Invite(SocketAddr),
    Close,
}

pub struct Endpoint {
    control: Sender<Control>,
    pub links: Receiver<Result<Link, String>>,
    addresses: Arc<Mutex<Addresses>>,
}

impl Endpoint {
    /// wait for players on `port`
    pub fn host(bind: &str, port: u16) -> Result<Endpoint, String> {
        let socket = UdpSocket::bind((bind, port)).map_err(|e| format!("Cannot host on port {port}: {e}"))?;
        Endpoint::start(socket, None)
    }
    /// call a host; the connection arrives on `links`
    pub fn call(address: &str, default_port: u16) -> Result<Endpoint, String> {
        let address = address.trim();
        let full = if address.contains(':') { address.to_string() } else { format!("{address}:{default_port}") };
        let target = full.to_socket_addrs().map_err(|e| format!("That address was not understood: {e}"))?.find(SocketAddr::is_ipv4).ok_or("That address was not found.")?;
        let bind = if target.ip().is_loopback() { "127.0.0.1" } else { "0.0.0.0" };
        let socket = UdpSocket::bind((bind, 0)).map_err(|e| format!("Could not open a connection: {e}"))?;
        Endpoint::start(socket, Some(target))
    }
    fn start(socket: UdpSocket, target: Option<SocketAddr>) -> Result<Endpoint, String> {
        socket.set_read_timeout(Some(Duration::from_millis(8))).map_err(|e| e.to_string())?;
        let here = socket.local_addr().map_err(|e| e.to_string())?;
        let local = if here.ip().is_loopback() { here.to_string() } else { format!("{}:{}", local_ip(), here.port()) };
        let addresses = Arc::new(Mutex::new(Addresses { local, public: None }));
        let (control, orders) = channel();
        let (found, links) = channel();
        let shared = addresses.clone();
        std::thread::spawn(move || Worker::new(socket, target, orders, found, shared).run());
        Ok(Endpoint { control, links, addresses })
    }
    pub fn addresses(&self) -> Addresses {
        self.addresses.lock().map(|a| a.clone()).unwrap_or_default()
    }
    /// open the router for a guest who cannot get through
    pub fn invite(&self, address: &str) -> Result<(), String> {
        let target = address.trim().to_socket_addrs().ok().and_then(|mut a| a.find(SocketAddr::is_ipv4)).ok_or("That is not an address like 203.0.113.5:51234.")?;
        let _ = self.control.send(Control::Invite(target));
        Ok(())
    }
    /// take no more players; those already connected stay
    pub fn close(&self) {
        let _ = self.control.send(Control::Close);
    }
}

/// this computer's address on the local network
fn local_ip() -> IpAddr {
    // "connecting" a UDP socket sends nothing; it only picks the interface that would be used
    UdpSocket::bind("0.0.0.0:0")
        .and_then(|s| {
            s.connect("10.255.255.255:1")?;
            s.local_addr()
        })
        .map(|a| a.ip())
        .unwrap_or(IpAddr::from([127, 0, 0, 1]))
}

struct Peer {
    address: SocketAddr,
    id: u32,
    outgoing: Receiver<String>,
    incoming: Sender<Option<String>>,
    next: u32,
    unacked: VecDeque<(u32, Vec<u8>, Option<Instant>)>,
    expected: u32,
    early: BTreeMap<u32, (bool, Vec<u8>)>,
    partial: Vec<u8>,
    heard: Instant,
    spoke: Instant,
    closing: Option<Instant>,
}

struct Worker {
    socket: UdpSocket,
    /// the host we are calling, until it answers
    target: Option<SocketAddr>,
    call_id: u32,
    orders: Receiver<Control>,
    found: Sender<Result<Link, String>>,
    addresses: Arc<Mutex<Addresses>>,
    peers: Vec<Peer>,
    hosting: bool,
    abandoned: bool,
    invited: Vec<(SocketAddr, Instant)>,
    punched: Instant,
    called: Instant,
    started: Instant,
    stun: Option<SocketAddr>,
    stun_id: [u8; 12],
    stun_tries: u32,
    stun_at: Instant,
}

fn packet(kind: u8, id: u32, body: &[u8]) -> Vec<u8> {
    let mut p = Vec::with_capacity(7 + body.len());
    p.extend_from_slice(&MAGIC);
    p.push(kind);
    p.extend_from_slice(&id.to_le_bytes());
    p.extend_from_slice(body);
    p
}
fn word(b: &[u8]) -> u32 {
    u32::from_le_bytes([b[0], b[1], b[2], b[3]])
}
fn random() -> u32 {
    let t = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_nanos() as u64);
    static COUNT: AtomicU32 = AtomicU32::new(1);
    let n = u64::from(COUNT.fetch_add(1, Ordering::Relaxed));
    ((t ^ (n << 32)).wrapping_mul(0x9E37_79B9_7F4A_7C15) >> 32) as u32
}

impl Worker {
    fn new(socket: UdpSocket, target: Option<SocketAddr>, orders: Receiver<Control>, found: Sender<Result<Link, String>>, addresses: Arc<Mutex<Addresses>>) -> Worker {
        let loopback = socket.local_addr().is_ok_and(|a| a.ip().is_loopback());
        let stun = (!loopback).then(|| STUN.to_socket_addrs().ok().and_then(|mut a| a.find(SocketAddr::is_ipv4))).flatten();
        let mut stun_id = [0; 12];
        for chunk in stun_id.chunks_mut(4) {
            chunk.copy_from_slice(&random().to_le_bytes());
        }
        let now = Instant::now();
        let long_ago = now.checked_sub(Duration::from_secs(60)).unwrap_or(now);
        Worker { socket, target, call_id: random(), orders, found, addresses, peers: Vec::new(), hosting: target.is_none(), abandoned: false, invited: Vec::new(), punched: long_ago, called: long_ago, started: now, stun, stun_id, stun_tries: 0, stun_at: long_ago }
    }

    fn put(socket: &UdpSocket, data: &[u8], to: SocketAddr) {
        let loss = LOSS.load(Ordering::Relaxed);
        if loss > 0 && random() % 100 < loss {
            return;
        }
        let _ = socket.send_to(data, to);
    }

    fn run(mut self) {
        let mut buffer = [0u8; 2048];
        loop {
            // wait briefly for one packet, then take whatever else has arrived
            if let Ok((n, from)) = self.socket.recv_from(&mut buffer) {
                self.receive(&buffer[..n], from);
                let _ = self.socket.set_nonblocking(true);
                for _ in 0..256 {
                    let Ok((n, from)) = self.socket.recv_from(&mut buffer) else { break };
                    self.receive(&buffer[..n], from);
                }
                let _ = self.socket.set_nonblocking(false);
            }
            if !self.obey() {
                return;
            }
            self.ask_outside_address();
            self.call();
            self.punch();
            self.serve();
            if self.abandoned && self.peers.is_empty() {
                return;
            }
        }
    }

    /// false when nothing is left to do
    fn obey(&mut self) -> bool {
        loop {
            match self.orders.try_recv() {
                Ok(Control::Invite(to)) => {
                    self.invited.retain(|i| i.0 != to);
                    self.invited.push((to, Instant::now()));
                }
                Ok(Control::Close) => {
                    self.hosting = false;
                    self.invited.clear();
                }
                Err(TryRecvError::Empty) => return true,
                Err(TryRecvError::Disconnected) => {
                    // the game has let go: finish saying goodbye, then stop
                    self.hosting = false;
                    self.target = None;
                    self.abandoned = true;
                    return !self.peers.is_empty();
                }
            }
        }
    }

    fn ask_outside_address(&mut self) {
        let Some(server) = self.stun else { return };
        if self.stun_tries >= 5 || self.stun_at.elapsed() < Duration::from_millis(700) || self.addresses.lock().is_ok_and(|a| a.public.is_some()) {
            return;
        }
        // a STUN binding request: type 1, no attributes, the fixed cookie, our transaction id
        let mut ask = vec![0, 1, 0, 0, 0x21, 0x12, 0xA4, 0x42];
        ask.extend_from_slice(&self.stun_id);
        let _ = self.socket.send_to(&ask, server);
        self.stun_tries += 1;
        self.stun_at = Instant::now();
    }

    fn outside_address(&mut self, data: &[u8]) {
        if data.len() < 20 || data[0..2] != [1, 1] || data[8..20] != self.stun_id {
            return;
        }
        let cookie = [0x21u8, 0x12, 0xA4, 0x42];
        let mut at = 20;
        while at + 4 <= data.len() {
            let kind = u16::from_be_bytes([data[at], data[at + 1]]);
            let length = u16::from_be_bytes([data[at + 2], data[at + 3]]) as usize;
            let Some(value) = data.get(at + 4..at + 4 + length) else { return };
            // XOR-MAPPED-ADDRESS, IPv4
            if kind == 0x0020 && length >= 8 && value[1] == 1 {
                let port = u16::from_be_bytes([value[2] ^ cookie[0], value[3] ^ cookie[1]]);
                let ip: [u8; 4] = std::array::from_fn(|i| value[4 + i] ^ cookie[i]);
                if let Ok(mut a) = self.addresses.lock() {
                    a.public = Some(SocketAddr::from((ip, port)).to_string());
                }
                return;
            }
            at += 4 + length.div_ceil(4) * 4;
        }
    }

    fn call(&mut self) {
        let Some(target) = self.target else { return };
        if self.started.elapsed() > CALLING {
            self.target = None;
            let _ = self.found.send(Err("Could not reach the host. Check the address, and that the host has let your address in.".into()));
        } else if self.called.elapsed() > Duration::from_millis(350) {
            Self::put(&self.socket, &packet(SYN, self.call_id, &[]), target);
            self.called = Instant::now();
        }
    }

    fn punch(&mut self) {
        if self.punched.elapsed() < Duration::from_millis(350) {
            return;
        }
        self.punched = Instant::now();
        self.invited.retain(|i| i.1.elapsed() < CALLING);
        for (to, _) in &self.invited {
            if !self.peers.iter().any(|p| p.address == *to) {
                Self::put(&self.socket, &packet(PUNCH, 0, &[]), *to);
            }
        }
    }

    fn add_peer(&mut self, address: SocketAddr, id: u32) {
        let (send, outgoing) = channel();
        let (incoming, receive) = channel();
        let now = Instant::now();
        if self.found.send(Ok(Link { send, receive })).is_ok() {
            self.peers.push(Peer { address, id, outgoing, incoming, next: 0, unacked: VecDeque::new(), expected: 0, early: BTreeMap::new(), partial: Vec::new(), heard: now, spoke: now, closing: None });
        }
    }

    fn receive(&mut self, data: &[u8], from: SocketAddr) {
        if Some(from) == self.stun {
            return self.outside_address(data);
        }
        if data.len() < 7 || data[0..2] != MAGIC {
            return;
        }
        let (kind, id, body) = (data[2], word(&data[3..7]), &data[7..]);
        let known = self.peers.iter().position(|p| p.address == from && p.id == id);
        match (kind, known) {
            (SYN, None) if self.hosting && self.peers.len() < MAX_LINKS => {
                self.add_peer(from, id);
                Self::put(&self.socket, &packet(SYNACK, id, &[]), from);
            }
            // our answer was lost: say it again
            (SYN, Some(_)) => Self::put(&self.socket, &packet(SYNACK, id, &[]), from),
            (SYNACK, None) if self.target == Some(from) && id == self.call_id => {
                self.target = None;
                self.add_peer(from, id);
            }
            (DATA, Some(i)) if body.len() >= 5 => {
                let p = &mut self.peers[i];
                p.heard = Instant::now();
                let seq = word(body);
                if seq >= p.expected && seq < p.expected + 4 * WINDOW as u32 {
                    p.early.insert(seq, (body[4] != 0, body[5..].to_vec()));
                }
                while let Some((last, part)) = p.early.remove(&p.expected) {
                    p.expected += 1;
                    p.partial.extend(part);
                    if p.partial.len() > MAX_MESSAGE {
                        p.closing = Some(Instant::now());
                        p.partial.clear();
                    } else if last {
                        if let Ok(text) = String::from_utf8(std::mem::take(&mut p.partial)) {
                            let _ = p.incoming.send(Some(text));
                        }
                    }
                }
                Self::put(&self.socket, &packet(ACK, id, &p.expected.to_le_bytes()), from);
            }
            (ACK, Some(i)) if body.len() >= 4 => {
                let p = &mut self.peers[i];
                p.heard = Instant::now();
                let have = word(body);
                while p.unacked.front().is_some_and(|u| u.0 < have) {
                    p.unacked.pop_front();
                }
            }
            (PING, Some(i)) => self.peers[i].heard = Instant::now(),
            (BYE, Some(i)) => {
                let _ = self.peers[i].incoming.send(None);
                self.peers.remove(i);
            }
            _ => {}
        }
    }

    /// send what is waiting, repeat what was not heard, and drop the silent
    fn serve(&mut self) {
        let socket = &self.socket;
        self.peers.retain_mut(|p| {
            loop {
                match p.outgoing.try_recv() {
                    Ok(text) => {
                        let bytes = text.as_bytes();
                        let count = bytes.len().div_ceil(CHUNK).max(1);
                        for i in 0..count {
                            let mut body = p.next.to_le_bytes().to_vec();
                            body.push(u8::from(i + 1 == count));
                            body.extend_from_slice(&bytes[(i * CHUNK).min(bytes.len())..((i + 1) * CHUNK).min(bytes.len())]);
                            p.unacked.push_back((p.next, body, None));
                            p.next += 1;
                        }
                    }
                    Err(TryRecvError::Empty) => break,
                    Err(TryRecvError::Disconnected) => {
                        p.closing.get_or_insert_with(Instant::now);
                        break;
                    }
                }
            }
            for u in p.unacked.iter_mut().take(WINDOW) {
                if u.2.is_none_or(|t| t.elapsed() > RESEND) {
                    Self::put(socket, &packet(DATA, p.id, &u.1), p.address);
                    u.2 = Some(Instant::now());
                    p.spoke = Instant::now();
                }
            }
            if p.spoke.elapsed() > Duration::from_millis(900) {
                Self::put(socket, &packet(PING, p.id, &[]), p.address);
                p.spoke = Instant::now();
            }
            if let Some(since) = p.closing {
                if p.unacked.is_empty() || since.elapsed() > Duration::from_secs(1) {
                    for _ in 0..3 {
                        Self::put(socket, &packet(BYE, p.id, &[]), p.address);
                    }
                    let _ = p.incoming.send(None);
                    return false;
                }
            } else if p.heard.elapsed() > SILENCE {
                let _ = p.incoming.send(None);
                return false;
            }
            true
        });
    }
}
