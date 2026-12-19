import crypto from 'node:crypto';
import { isAllowedOrigin } from './security.js';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function encodeWsFrame(opcode, payloadBuf) {
  const payload = Buffer.isBuffer(payloadBuf) ? payloadBuf : Buffer.from(payloadBuf || '');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function createWsClient(socket) {
  let closed = false;
  let buffer = Buffer.alloc(0);
  const listeners = { message: [], close: [] };

  const client = {
    id: `ws-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    userId: null,
    name: 'Invitado',
    heroId: 'elf_noel',
    roomId: null,
    side: null,
    lastPong: Date.now(),
    sendJson(obj) {
      if (closed || socket.destroyed) return;
      try {
        const data = Buffer.from(JSON.stringify(obj), 'utf8');
        socket.write(encodeWsFrame(0x1, data));
      } catch {}
    },
    ping() {
      if (closed || socket.destroyed) return;
      try {
        socket.write(encodeWsFrame(0x9, Buffer.alloc(0)));
      } catch {}
    },
    close() {
      if (closed) return;
      closed = true;
      try {
        socket.write(encodeWsFrame(0x8, Buffer.alloc(0)));
      } catch {}
      try {
        socket.end();
      } catch {}
      for (const fn of listeners.close) fn();
    },
    on(event, fn) {
      if (listeners[event]) listeners[event].push(fn);
    },
  };

  socket.on('data', (chunk) => {
    if (closed) return;
    buffer = Buffer.concat([buffer, chunk]);
    if (buffer.length > 131072) {
      client.close();
      return;
    }

    while (buffer.length >= 2) {
      const b0 = buffer[0];
      const b1 = buffer[1];
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (buffer.length < 4) return;
        payloadLen = buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (buffer.length < 10) return;
        payloadLen = Number(buffer.readBigUInt64BE(2));
        offset = 10;
      }

      if (payloadLen > 65536) {
        client.close();
        return;
      }

      const maskLen = masked ? 4 : 0;
      if (buffer.length < offset + maskLen + payloadLen) return;

      const maskKey = masked ? buffer.subarray(offset, offset + 4) : null;
      offset += maskLen;
      const payload = Buffer.from(buffer.subarray(offset, offset + payloadLen));
      buffer = buffer.subarray(offset + payloadLen);

      if (masked && maskKey) {
        for (let i = 0; i < payload.length; i++) {
          payload[i] ^= maskKey[i & 3];
        }
      }

      if (opcode === 0x8) {
        client.close();
        return;
      } else if (opcode === 0x9) {
        // Ping -> Pong
        try {
          socket.write(encodeWsFrame(0xa, payload));
        } catch {}
      } else if (opcode === 0xa) {
        client.lastPong = Date.now();
      } else if (opcode === 0x1) {
        const text = payload.toString('utf8');
        try {
          const parsed = JSON.parse(text);
          for (const fn of listeners.message) fn(parsed);
        } catch {}
      }
    }
  });

  socket.on('close', () => {
    if (!closed) {
      closed = true;
      for (const fn of listeners.close) fn();
    }
  });
  socket.on('error', () => {
    if (!closed) {
      closed = true;
      for (const fn of listeners.close) fn();
    }
  });

  return client;
}

/**
 * Attaches a zero-dependency RFC 6455 WebSocket MOBA 1v1 Arena Matchmaking & Real-time
 * Sync server on `/ws/arena` to the existing Node HTTP server.
 */
export function attachArenaWebSocket(httpServer) {
  const clients = new Set();
  const queue = [];
  const rooms = new Map();

  function broadcastLobbyStats() {
    const online = clients.size;
    const queued = queue.map((c) => ({ userId: c.userId, name: c.name, heroId: c.heroId }));
    for (const c of clients) {
      if (!c.roomId) {
        c.sendJson({ type: 'lobby', online, queued });
      }
    }
  }

  function removeFromQueue(client) {
    const idx = queue.indexOf(client);
    if (idx !== -1) queue.splice(idx, 1);
  }

  function leaveRoom(client, notifyPeer = true) {
    if (!client.roomId) return;
    const room = rooms.get(client.roomId);
    client.roomId = null;
    client.side = null;
    if (!room) return;
    const peer = room.blue === client ? room.red : room.blue;
    rooms.delete(room.id);
    if (peer) {
      peer.roomId = null;
      peer.side = null;
      if (notifyPeer) {
        peer.sendJson({ type: 'peer_left', reason: 'Tu rival salió de la arena.' });
      }
    }
  }

  function tryPairQueue() {
    while (queue.length >= 2) {
      const blue = queue.shift();
      let redIdx = queue.findIndex((c) => !c.userId || c.userId !== blue.userId);
      if (redIdx === -1) redIdx = 0;
      const red = queue.splice(redIdx, 1)[0];
      if (!blue || !red) break;

      const roomId = `arena-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      blue.roomId = roomId;
      blue.side = 'blue';
      red.roomId = roomId;
      red.side = 'red';
      rooms.set(roomId, { id: roomId, blue, red, createdAt: Date.now() });

      blue.sendJson({
        type: 'match_start',
        roomId,
        side: 'blue',
        opponent: { userId: red.userId, name: red.name, heroId: red.heroId },
      });
      red.sendJson({
        type: 'match_start',
        roomId,
        side: 'red',
        opponent: { userId: blue.userId, name: blue.name, heroId: blue.heroId },
      });
    }
    broadcastLobbyStats();
  }

  httpServer.on('upgrade', (req, socket) => {
    const urlPath = (req.url || '').split('?')[0];
    if (urlPath !== '/ws/arena') {
      socket.destroy();
      return;
    }

    const origin = req.headers.origin;
    if (origin && !isAllowedOrigin(origin)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const key = req.headers['sec-websocket-key'];
    if (!key) {
      socket.destroy();
      return;
    }

    const accept = crypto
      .createHash('sha1')
      .update(key + WS_GUID)
      .digest('base64');

    const headers = [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${accept}`,
      '\r\n',
    ].join('\r\n');

    socket.write(headers);
    socket.setNoDelay(true);

    const client = createWsClient(socket);
    clients.add(client);

    client.on('message', (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'hello') {
        client.userId = msg.userId ? String(msg.userId).slice(0, 64) : null;
        client.name = String(msg.name || 'Jugador').slice(0, 32);
        client.heroId = String(msg.heroId || 'elf_noel').slice(0, 40);
        broadcastLobbyStats();
        return;
      }

      if (msg.type === 'find_match') {
        if (msg.userId) client.userId = String(msg.userId).slice(0, 64);
        if (msg.name) client.name = String(msg.name).slice(0, 32);
        if (msg.heroId) client.heroId = String(msg.heroId).slice(0, 40);
        leaveRoom(client, true);
        removeFromQueue(client);
        queue.push(client);
        client.sendJson({ type: 'queued', position: queue.length });
        tryPairQueue();
        return;
      }

      if (msg.type === 'cancel_match') {
        removeFromQueue(client);
        leaveRoom(client, true);
        broadcastLobbyStats();
        return;
      }

      // Relay live combat frames inside room
      if (client.roomId) {
        const room = rooms.get(client.roomId);
        if (!room) return;
        const peer = room.blue === client ? room.red : room.blue;
        if (!peer) return;
        if (msg.type === 'state' || msg.type === 'skill' || msg.type === 'hit' || msg.type === 'objective' || msg.type === 'match_end') {
          peer.sendJson(msg);
          if (msg.type === 'match_end') {
            leaveRoom(client, false);
          }
        }
      }
    });

    client.on('close', () => {
      clients.delete(client);
      removeFromQueue(client);
      leaveRoom(client, true);
      broadcastLobbyStats();
    });

    client.sendJson({ type: 'connected', online: clients.size });
    broadcastLobbyStats();
  });

  // Heartbeat every 25s so Railway proxy keeps WebSockets alive cleanly
  const heartbeat = setInterval(() => {
    const now = Date.now();
    for (const c of clients) {
      if (now - c.lastPong > 75000) {
        c.close();
      } else {
        c.ping();
      }
    }
  }, 25000);
  heartbeat.unref?.();

  return {
    getOnlineCount: () => clients.size,
    getActiveRoomsCount: () => rooms.size,
  };
}
