#!/usr/bin/env python3
"""Browser relay for Starfall Reach online multiplayer. Standard library only.

A web page cannot wait for others to connect to it, so this passes messages between the host's
browser and each guest's (WebSocket). It knows nothing about the game.

A host keeps one spare connection open at /host. A guest arriving at /join is paired with it, and
the host's page then opens another spare for the next guest. Each match has its own room
(?room=...); /matches lists the rooms that are waiting for players.

Two ways to run it:
  python tools/relay.py
      On a player's own computer. Friends join by IP address (port 7777); only a browser on this
      computer may host.
  python tools/relay.py --web starfall.html
      As a web server: it also serves the game page, and anyone who opens it may host or join.
      Put it behind a proxy that adds HTTPS if it is reachable from the internet.
"""
import argparse
import asyncio
import base64
import hashlib
import ipaddress
import json
import pathlib
import struct
from urllib.parse import parse_qs, urlsplit

MAX_FRAME = 1_000_000
QUIET = 25        # a ping goes out after this many quiet seconds; three unanswered ones end the connection
GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'


class Conn:
    def __init__(self, writer, room, name):
        self.writer, self.room, self.name = writer, room, name
        self.partner = None


class Relay:
    def __init__(self, web, most):
        self.web, self.most, self.open = web, most, 0
        self.waiting = []   # host connections with a place free
        self.hosts = []     # every host connection, to count the players in each room

    def matches(self):
        seen, out = set(), []
        for c in self.waiting:
            if c.room and c.room not in seen:
                seen.add(c.room)
                taken = sum(1 for h in self.hosts if h.room == c.room and h.partner)
                out.append({'id': c.room, 'name': c.name, 'players': taken + 1})
        return json.dumps(out)

    async def handle(self, reader, writer):
        if self.open >= self.most:
            writer.close()
            return
        self.open += 1
        me = None
        try:
            me = await self.serve(reader, writer)
        except (asyncio.IncompleteReadError, asyncio.LimitOverrunError, ConnectionError, OSError, asyncio.TimeoutError):
            pass
        finally:
            self.open -= 1
            self.leave(me)
            writer.close()

    async def serve(self, reader, writer):
        head = (await asyncio.wait_for(reader.readuntil(b'\r\n\r\n'), 10)).decode('latin-1')
        lines = head.split('\r\n')
        path = lines[0].split(' ')[1] if len(lines[0].split(' ')) > 1 else '/'
        headers = {k.strip().lower(): v.strip() for k, v in (l.split(':', 1) for l in lines[1:] if ':' in l)}
        url = urlsplit(path)
        last = url.path.rsplit('/', 1)[-1]
        key = headers.get('sec-websocket-key')
        if not key:
            await self.plain(writer, url.path, last)
            return None
        hosting = last == 'host'
        if hosting and not self.web and not self.may_host(writer, headers.get('origin')):
            await self.reply(writer, '403 Forbidden', 'text/plain', b'Hosting is only for this computer')
            return None
        query = parse_qs(url.query)
        room = ''.join(ch for ch in query.get('room', [''])[0] if ch.isascii() and ch.isalnum())[:16]
        name = ''.join(ch for ch in query.get('name', [''])[0] if ch.isprintable())[:48]
        me = Conn(writer, room, name)
        found = None
        if not hosting:
            for i in range(len(self.waiting) - 1, -1, -1):
                if self.waiting[i].room == me.room:
                    found = self.waiting.pop(i)
                    break
        if found:
            me.partner, found.partner = found, me
        accept = base64.b64encode(hashlib.sha1((key + GUID).encode()).digest()).decode()
        writer.write(f'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {accept}\r\n\r\n'.encode())
        await writer.drain()
        if hosting:
            self.hosts.append(me)
            self.waiting.append(me)
        elif not found:
            await self.send(me, 0x81, b'{"t":"refuse","why":"That match is not open. It may have started, or nobody is hosting."}')
            await self.send(me, 0x88, b'')
            await asyncio.sleep(0.2)
            return me
        unanswered = 0
        while True:
            try:
                first2 = await asyncio.wait_for(reader.readexactly(2), QUIET)
            except asyncio.TimeoutError:
                unanswered += 1
                if unanswered > 3:
                    break
                await self.send(me, 0x89, b'')
                continue
            unanswered = 0
            frame = await self.frame(reader, first2)
            if frame is None:
                break
            first, data = frame
            op = first & 0x0f
            if op == 8:
                break
            if op == 9:
                await self.send(me, 0x8a, data)
            elif op != 10 and me.partner:
                await self.send(me.partner, first, data)
        return me

    async def frame(self, reader, head):
        """a browser's frame: its first byte, and the payload with the mask taken off"""
        if not head[1] & 0x80:
            return None
        length = head[1] & 0x7f
        if length == 126:
            length = struct.unpack('>H', await reader.readexactly(2))[0]
        elif length == 127:
            length = struct.unpack('>Q', await reader.readexactly(8))[0]
        if length > MAX_FRAME:
            return None
        mask = await reader.readexactly(4)
        data = bytearray(await reader.readexactly(length))
        for i in range(length):
            data[i] ^= mask[i % 4]
        return head[0], bytes(data)

    async def send(self, to, first, data):
        n = len(data)
        frame = bytes([first]) + (bytes([n]) if n < 126 else b'\x7e' + struct.pack('>H', n) if n < 65536 else b'\x7f' + struct.pack('>Q', n)) + data
        try:
            to.writer.write(frame)
            await to.writer.drain()
        except (ConnectionError, OSError):
            to.writer.close()

    def leave(self, me):
        """one side has gone: forget it and hang up on the other"""
        if me is None:
            return
        self.waiting = [c for c in self.waiting if c is not me]
        self.hosts = [c for c in self.hosts if c is not me]
        other, me.partner = me.partner, None
        if other:
            other.partner = None
            other.writer.close()

    def may_host(self, writer, origin):
        """on a player's own computer, hosting is only for a browser on that computer"""
        from_ip, to_ip = writer.get_extra_info('peername')[0], writer.get_extra_info('sockname')[0]
        here = from_ip == to_ip or ipaddress.ip_address(from_ip.split('%')[0]).is_loopback
        # and not for a web site that the same browser happens to have open
        page = origin is None or origin == 'null' or origin.startswith(('file:', 'http://localhost', 'http://127.0.0.1'))
        return here and page

    async def reply(self, writer, status, kind, body):
        writer.write(f'HTTP/1.1 {status}\r\nContent-Type: {kind}\r\nContent-Length: {len(body)}\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n'.encode() + body)
        await writer.drain()

    async def plain(self, writer, route, last):
        if self.web and last == 'matches':
            await self.reply(writer, '200 OK', 'application/json', self.matches().encode())
        elif self.web and (route == '/' or last in ('index.html', 'starfall.html')):
            try:
                await self.reply(writer, '200 OK', 'text/html; charset=utf-8', self.web.read_bytes())
            except OSError as e:
                await self.reply(writer, '500 Internal Server Error', 'text/plain', f'Cannot read the game page: {e}'.encode())
        elif self.web:
            await self.reply(writer, '404 Not Found', 'text/plain', b'Not found')
        else:
            await self.reply(writer, '200 OK', 'text/plain; charset=utf-8', b"Starfall Reach is ready for browser players.\nOpen starfall.html, choose Online multiplayer, and join with this computer's IP address.\n")


async def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--port', type=int, default=7777)
    ap.add_argument('--bind', default='0.0.0.0')
    ap.add_argument('--web', type=pathlib.Path, help='also serve this game page, and let anyone host')
    args = ap.parse_args()
    relay = Relay(args.web, 600 if args.web else 40)
    server = await asyncio.start_server(relay.handle, args.bind, args.port, limit=2 ** 16)
    print(f'Starfall relay listening on {args.bind}:{args.port}' + (f', serving {args.web}' if args.web else ''), flush=True)
    async with server:
        await server.serve_forever()


if __name__ == '__main__':
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
