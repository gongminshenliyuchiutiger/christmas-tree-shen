/**
 * 即時連線與雙通道同步模組
 * 主控端：同時常駐 Nostr 與 MQTT 兩條通道，確保不同網路環境的參與者皆可連入。
 * 參與者端：先連 Nostr，1.2 秒未收到 sync 則平行開啟 MQTT，先收到者勝出並關閉另一條。
 */

const NOSTR_URLS = [
  'https://cdn.jsdelivr.net/npm/trystero@0.27.0/+esm',
  'https://esm.run/trystero@0.27.0'
];

const MQTT_URLS = [
  'https://cdn.jsdelivr.net/npm/@trystero-p2p/mqtt@0.27.0/+esm',
  'https://esm.run/@trystero-p2p/mqtt@0.27.0'
];

const MQTT_DIRECT_URLS = [
  'https://cdn.jsdelivr.net/npm/mqtt@5.10.4/+esm',
  'https://esm.run/mqtt@5.10.4'
];

const WSS_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt'
];

const APP_ID_NOSTR = 'christmastreeshen.nostr.v1';
const APP_ID_MQTT = 'christmastreeshen.mqtt.v1';

const RTC_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' }
  ]
};

function extractPeerId(ctxOrId) {
  if (typeof ctxOrId === 'string') return ctxOrId;
  if (ctxOrId && typeof ctxOrId.peerId === 'string') return ctxOrId.peerId;
  return '';
}

async function importWithFallback(urls) {
  for (const url of urls) {
    try {
      return await import(url);
    } catch (_) {
      // 嘗試下一個備援 CDN
    }
  }
  throw new Error('無法載入即時連線模組');
}

function safeSend(sendFn, data, targetPeerId = null) {
  try {
    const p = targetPeerId ? sendFn(data, { target: targetPeerId }) : sendFn(data);
    if (p && typeof p.catch === 'function') {
      p.catch(() => {});
    }
  } catch (_) {
    // 忽略目標已離線造成的傳送錯誤
  }
}

export function createHostRealtime({
  roomId,
  getSyncState,
  onParticipantWish,
  onParticipantFirework,
  onPresenceChange
}) {
  let activeRoomId = roomId;
  let stateVersion = 1;
  let channels = [];
  let isDestroyed = false;

  // 記錄已處理的 msgId 避免重送重複寫入（保留最近 500 筆）
  const processedMsgIds = new Set();
  const processedQueue = [];

  // peerId -> { participantId, name, channelKey, lastSeen }
  const connectedPeers = new Map();

  function markProcessed(msgId) {
    if (!msgId) return true;
    if (processedMsgIds.has(msgId)) return false;
    processedMsgIds.add(msgId);
    processedQueue.push(msgId);
    if (processedQueue.length > 500) {
      const oldest = processedQueue.shift();
      processedMsgIds.delete(oldest);
    }
    return true;
  }

  function emitPresence() {
    if (typeof onPresenceChange !== 'function') return;
    const uniqueParticipants = new Map();
    const now = Date.now();
    for (const [peerId, info] of connectedPeers.entries()) {
      if (now - info.lastSeen > 35000) {
        connectedPeers.delete(peerId);
        continue;
      }
      const pKey = info.participantId || peerId;
      uniqueParticipants.set(pKey, {
        participantId: pKey,
        name: info.name || '匿名旅人',
        lastSeen: info.lastSeen
      });
    }
    onPresenceChange({
      peerCount: uniqueParticipants.size,
      participants: Array.from(uniqueParticipants.values())
    });
  }

  async function setupChannel(channelKey, urls, appId) {
    const mod = await importWithFallback(urls);
    if (isDestroyed) return null;

    const room = mod.joinRoom({ appId, identity: 'none', rtcConfig: RTC_CONFIG }, activeRoomId);

    const [sendSync] = room.makeAction('sync');
    const [sendAck] = room.makeAction('ack');
    const [sendPong] = room.makeAction('pong');
    const [, onHello] = room.makeAction('hello');
    const [, onPing] = room.makeAction('ping');
    const [, onWish] = room.makeAction('wish');
    const [, onFw] = room.makeAction('fw');

    room.onPeerJoin((ctx) => {
      const peerId = extractPeerId(ctx);
      if (!peerId) return;
      connectedPeers.set(peerId, {
        participantId: '',
        name: '',
        channelKey,
        lastSeen: Date.now()
      });
      safeSend(sendSync, { version: stateVersion, state: getSyncState() }, peerId);
      emitPresence();
    });

    room.onPeerLeave((ctx) => {
      const peerId = extractPeerId(ctx);
      if (!peerId) return;
      connectedPeers.delete(peerId);
      emitPresence();
    });

    onHello((data, ctx) => {
      const peerId = extractPeerId(ctx);
      if (!peerId) return;
      const info = data && typeof data === 'object' ? data : {};
      connectedPeers.set(peerId, {
        participantId: String(info.participantId || peerId).slice(0, 48),
        name: String(info.name || '').trim().slice(0, 16),
        channelKey,
        lastSeen: Date.now()
      });
      safeSend(sendSync, { version: stateVersion, state: getSyncState() }, peerId);
      emitPresence();
    });

    onPing((data, ctx) => {
      const peerId = extractPeerId(ctx);
      if (!peerId) return;
      const info = data && typeof data === 'object' ? data : {};
      const existing = connectedPeers.get(peerId) || { channelKey };
      connectedPeers.set(peerId, {
        participantId: String(info.participantId || existing.participantId || peerId).slice(0, 48),
        name: String(info.name || existing.name || '').trim().slice(0, 16),
        channelKey,
        lastSeen: Date.now()
      });
      const needSync = Number(info.clientVersion || 0) !== stateVersion;
      const payload = needSync
        ? { version: stateVersion, state: getSyncState() }
        : { version: stateVersion };
      safeSend(sendPong, payload, peerId);
    });

    onWish((data, ctx) => {
      const peerId = extractPeerId(ctx);
      if (!data || typeof data !== 'object') return;
      const msgId = String(data.msgId || '');
      const isNew = markProcessed(msgId);
      if (isNew && typeof onParticipantWish === 'function') {
        onParticipantWish({
          participantId: String(data.participantId || peerId).slice(0, 48),
          text: String(data.text || '').trim().slice(0, 30),
          author: String(data.author || '').trim().slice(0, 16),
          theme: String(data.theme || 'gold')
        });
      }
      if (peerId) safeSend(sendAck, { msgId, version: stateVersion }, peerId);
    });

    onFw((data, ctx) => {
      const peerId = extractPeerId(ctx);
      if (!data || typeof data !== 'object') return;
      const msgId = String(data.msgId || '');
      const isNew = markProcessed(msgId);
      if (isNew && typeof onParticipantFirework === 'function') {
        onParticipantFirework({
          participantId: String(data.participantId || peerId).slice(0, 48),
          author: String(data.author || '').trim().slice(0, 16)
        });
      }
      if (peerId) safeSend(sendAck, { msgId, version: stateVersion }, peerId);
    });

    return {
      channelKey,
      room,
      sendSync
    };
  }

  async function start() {
    await stop();
    isDestroyed = false;
    const tasks = [
      setupChannel('nostr', NOSTR_URLS, APP_ID_NOSTR).catch((err) => {
        console.warn('[Realtime] Host Nostr 通道初始化失敗:', err);
        return null;
      }),
      setupChannel('mqtt', MQTT_URLS, APP_ID_MQTT).catch((err) => {
        console.warn('[Realtime] Host MQTT 通道初始化失敗:', err);
        return null;
      })
    ];
    const results = await Promise.all(tasks);
    channels = results.filter(Boolean);

    // 同瀏覽器多開分頁即時通道（支援同機測試與離線雙開；可用 ?notlocal=1 強制走遠端網路）
    const disableLocal = new URLSearchParams(window.location.search).has('notlocal');
    if (!disableLocal && typeof BroadcastChannel !== 'undefined' && !isDestroyed) {
      const bc = new BroadcastChannel(`cts_room_${activeRoomId}`);
      const hostPeerId = `bc-host-${Date.now()}`;
      const bcSend = (action, data, targetPeerId = null) => {
        bc.postMessage({ action, data, from: hostPeerId, to: targetPeerId || null });
      };
      bc.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg || msg.from === hostPeerId) return;
        if (msg.to && msg.to !== hostPeerId) return;
        const peerId = msg.from || 'bc-peer';
        const data = msg.data;
        if (msg.action === 'hello') {
          const info = data && typeof data === 'object' ? data : {};
          connectedPeers.set(peerId, {
            participantId: String(info.participantId || peerId).slice(0, 48),
            name: String(info.name || '').trim().slice(0, 16),
            channelKey: 'local',
            lastSeen: Date.now()
          });
          bcSend('sync', { version: stateVersion, state: getSyncState() }, peerId);
          emitPresence();
        } else if (msg.action === 'ping') {
          const info = data && typeof data === 'object' ? data : {};
          const existing = connectedPeers.get(peerId) || { channelKey: 'local' };
          connectedPeers.set(peerId, {
            participantId: String(info.participantId || existing.participantId || peerId).slice(0, 48),
            name: String(info.name || existing.name || '').trim().slice(0, 16),
            channelKey: 'local',
            lastSeen: Date.now()
          });
          const needSync = Number(info.clientVersion || 0) !== stateVersion;
          bcSend('pong', needSync ? { version: stateVersion, state: getSyncState() } : { version: stateVersion }, peerId);
        } else if (msg.action === 'wish' && data && typeof data === 'object') {
          const msgId = String(data.msgId || '');
          if (markProcessed(msgId) && typeof onParticipantWish === 'function') {
            onParticipantWish({
              participantId: String(data.participantId || peerId).slice(0, 48),
              text: String(data.text || '').trim().slice(0, 30),
              author: String(data.author || '').trim().slice(0, 16),
              theme: String(data.theme || 'gold')
            });
          }
          bcSend('ack', { msgId, version: stateVersion }, peerId);
        } else if (msg.action === 'fw' && data && typeof data === 'object') {
          const msgId = String(data.msgId || '');
          if (markProcessed(msgId) && typeof onParticipantFirework === 'function') {
            onParticipantFirework({
              participantId: String(data.participantId || peerId).slice(0, 48),
              author: String(data.author || '').trim().slice(0, 16)
            });
          }
          bcSend('ack', { msgId, version: stateVersion }, peerId);
        } else if (msg.action === 'leave') {
          connectedPeers.delete(peerId);
          emitPresence();
        }
      };
      channels.push({
        channelKey: 'local',
        room: { leave: () => { bc.close(); return Promise.resolve(); } },
        sendSync: (payload, targetOrOpts) => {
          const targetId = typeof targetOrOpts === 'string' ? targetOrOpts : targetOrOpts?.target;
          bcSend('sync', payload, targetId || null);
        }
      });
    }

    // 直連 MQTT over WebSocket 保底通道（無須 WebRTC ICE 打洞，穿透 4G/5G 與企業/校園 Wi-Fi）
    setupDirectMqttHost().catch((err) => {
      console.warn('[Realtime] Host Direct MQTT 初始化失敗:', err);
    });

    emitPresence();
    return channels.length > 0;
  }

  async function setupDirectMqttHost() {
    const mod = await importWithFallback(MQTT_DIRECT_URLS);
    if (isDestroyed) return;
    const mqttLib = mod.default || mod;
    const upTopic = `cts/v1/${activeRoomId}/up`;
    const downTopic = `cts/v1/${activeRoomId}/down`;

    await Promise.allSettled(
      WSS_BROKERS.map(async (brokerUrl, idx) => {
        if (isDestroyed) return;
        const client = await new Promise((resolve, reject) => {
          const c = mqttLib.connect(brokerUrl, {
            clientId: `cts_h_${Math.random().toString(36).slice(2, 10)}`,
            clean: true,
            forceNativeWebSocket: true,
            connectTimeout: 6000,
            reconnectPeriod: 4000
          });
          const t = setTimeout(() => {
            try { c.end(true); } catch (_) {}
            reject(new Error('MQTT connect timeout'));
          }, 6500);
          c.once('connect', () => {
            clearTimeout(t);
            resolve(c);
          });
          c.once('error', (err) => {
            clearTimeout(t);
            try { c.end(true); } catch (_) {}
            reject(err);
          });
        });

        if (isDestroyed) {
          client.end(true);
          return;
        }

        const mqttReply = (action, data, to = null) => {
          try {
            client.publish(downTopic, JSON.stringify({ action, data, to }));
          } catch (_) {}
        };

        client.subscribe(upTopic);
        client.on('message', (_topic, buf) => {
          let msg = null;
          try {
            msg = JSON.parse(buf.toString());
          } catch (_) {
            return;
          }
          if (!msg || typeof msg !== 'object') return;
          const peerId = String(msg.peerId || '');
          if (!peerId) return;
          const data = msg.data;

          if (msg.action === 'hello') {
            const info = data && typeof data === 'object' ? data : {};
            connectedPeers.set(peerId, {
              participantId: String(info.participantId || peerId).slice(0, 48),
              name: String(info.name || '').trim().slice(0, 16),
              channelKey: `wss-mqtt-${idx}`,
              lastSeen: Date.now()
            });
            mqttReply('sync', { version: stateVersion, state: getSyncState() }, peerId);
            emitPresence();
          } else if (msg.action === 'ping') {
            const info = data && typeof data === 'object' ? data : {};
            const existing = connectedPeers.get(peerId) || { channelKey: `wss-mqtt-${idx}` };
            connectedPeers.set(peerId, {
              participantId: String(info.participantId || existing.participantId || peerId).slice(0, 48),
              name: String(info.name || existing.name || '').trim().slice(0, 16),
              channelKey: `wss-mqtt-${idx}`,
              lastSeen: Date.now()
            });
            const needSync = Number(info.clientVersion || 0) !== stateVersion;
            mqttReply('pong', needSync ? { version: stateVersion, state: getSyncState() } : { version: stateVersion }, peerId);
          } else if (msg.action === 'wish' && data && typeof data === 'object') {
            const msgId = String(data.msgId || '');
            if (markProcessed(msgId) && typeof onParticipantWish === 'function') {
              onParticipantWish({
                participantId: String(data.participantId || peerId).slice(0, 48),
                text: String(data.text || '').trim().slice(0, 30),
                author: String(data.author || '').trim().slice(0, 16),
                theme: String(data.theme || 'gold')
              });
            }
            mqttReply('ack', { msgId, version: stateVersion }, peerId);
          } else if (msg.action === 'fw' && data && typeof data === 'object') {
            const msgId = String(data.msgId || '');
            if (markProcessed(msgId) && typeof onParticipantFirework === 'function') {
              onParticipantFirework({
                participantId: String(data.participantId || peerId).slice(0, 48),
                author: String(data.author || '').trim().slice(0, 16)
              });
            }
            mqttReply('ack', { msgId, version: stateVersion }, peerId);
          } else if (msg.action === 'leave') {
            connectedPeers.delete(peerId);
            emitPresence();
          }
        });

        channels.push({
          channelKey: `wss-mqtt-${idx}`,
          room: {
            leave: () => {
              try { client.end(true); } catch (_) {}
              return Promise.resolve();
            }
          },
          sendSync: (payload, targetOrOpts) => {
            const targetId = typeof targetOrOpts === 'string' ? targetOrOpts : targetOrOpts?.target;
            mqttReply('sync', payload, targetId || null);
          }
        });
      })
    );
  }

  async function stop() {
    isDestroyed = true;
    connectedPeers.clear();
    const leaving = channels.map((ch) => {
      try {
        return ch.room.leave();
      } catch (_) {
        return Promise.resolve();
      }
    });
    channels = [];
    await Promise.allSettled(leaving);
    emitPresence();
  }

  function broadcastSync() {
    stateVersion += 1;
    const payload = { version: stateVersion, state: getSyncState() };
    channels.forEach((ch) => {
      safeSend(ch.sendSync, payload);
    });
  }

  async function switchRoom(newRoomId) {
    activeRoomId = newRoomId;
    return start();
  }

  return {
    start,
    stop,
    broadcastSync,
    switchRoom,
    getVersion: () => stateVersion
  };
}

export function createParticipantRealtime({
  roomId,
  getParticipantMeta,
  onSyncState,
  onStatusChange,
  onAckSuccess,
  onAckFailed
}) {
  let nostrMod = null;
  let mqttMod = null;
  let activeChannels = new Map(); // channelKey -> { room, actions }
  let lockedChannelKey = null;
  let raceTimer = null;
  let connectTimeoutTimer = null;
  let pingTimer = null;
  let clientVersion = 0;
  let currentStatus = 'connecting'; // connecting | connected | disconnected
  let isReconnecting = false;

  // msgId -> { actionName, payload, retries, timerId }
  const pendingAckMap = new Map();

  function setStatus(status, detail = '') {
    currentStatus = status;
    if (typeof onStatusChange === 'function') {
      onStatusChange(status, detail);
    }
  }

  function sendHelloOnChannel(ch) {
    const meta = getParticipantMeta();
    safeSend(ch.sendHello, {
      participantId: meta.participantId,
      name: meta.name,
      clientVersion
    });
  }

  function lockPrimaryChannel(winnerKey) {
    if (lockedChannelKey === winnerKey) return;
    lockedChannelKey = winnerKey;
    clearTimeout(raceTimer);
    clearTimeout(connectTimeoutTimer);

    for (const [key, ch] of activeChannels.entries()) {
      if (key !== winnerKey) {
        try {
          ch.room.leave();
        } catch (_) {}
        activeChannels.delete(key);
      }
    }
    setStatus('connected');
    flushPendingQueue();
  }

  async function openChannel(channelKey) {
    if (activeChannels.has(channelKey)) return;
    const isNostr = channelKey === 'nostr';
    const mod = isNostr
      ? (nostrMod || (nostrMod = await importWithFallback(NOSTR_URLS)))
      : (mqttMod || (mqttMod = await importWithFallback(MQTT_URLS)));

    const appId = isNostr ? APP_ID_NOSTR : APP_ID_MQTT;
    const room = mod.joinRoom({ appId, identity: 'none', rtcConfig: RTC_CONFIG }, roomId);

    const [sendHello] = room.makeAction('hello');
    const [sendPing] = room.makeAction('ping');
    const [sendWish] = room.makeAction('wish');
    const [sendFw] = room.makeAction('fw');
    const [, onSync] = room.makeAction('sync');
    const [, onAck] = room.makeAction('ack');
    const [, onPong] = room.makeAction('pong');

    const chObj = {
      channelKey,
      room,
      sendHello,
      sendPing,
      sendWish,
      sendFw
    };
    activeChannels.set(channelKey, chObj);

    room.onPeerJoin(() => {
      sendHelloOnChannel(chObj);
    });

    onSync((data) => {
      if (!data || typeof data !== 'object') return;
      lockPrimaryChannel(channelKey);
      const nextVer = Number(data.version || 0);
      if (nextVer >= clientVersion && data.state) {
        clientVersion = nextVer;
        if (typeof onSyncState === 'function') {
          onSyncState(data.state, clientVersion);
        }
      }
    });

    onPong((data) => {
      if (!data || typeof data !== 'object') return;
      lockPrimaryChannel(channelKey);
      const nextVer = Number(data.version || 0);
      if (data.state && nextVer > clientVersion) {
        clientVersion = nextVer;
        if (typeof onSyncState === 'function') {
          onSyncState(data.state, clientVersion);
        }
      }
    });

    onAck((data) => {
      if (!data || typeof data !== 'object') return;
      const msgId = String(data.msgId || '');
      const pending = pendingAckMap.get(msgId);
      if (pending) {
        clearTimeout(pending.timerId);
        pendingAckMap.delete(msgId);
        if (typeof onAckSuccess === 'function') {
          onAckSuccess(msgId, pending.actionName);
        }
      }
    });

    // 進房立刻打招呼主動索取狀態
    sendHelloOnChannel(chObj);
  }

  async function openDirectMqttClient() {
    const mod = await importWithFallback(MQTT_DIRECT_URLS);
    const mqttLib = mod.default || mod;
    const upTopic = `cts/v1/${roomId}/up`;
    const downTopic = `cts/v1/${roomId}/down`;

    await Promise.allSettled(
      WSS_BROKERS.map(async (brokerUrl, idx) => {
        const chKey = `wss-mqtt-${idx}`;
        if (activeChannels.has(chKey) || (lockedChannelKey && lockedChannelKey !== chKey)) return;
        const clientPeerId = `mq-c-${idx}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

        const client = await new Promise((resolve, reject) => {
          const c = mqttLib.connect(brokerUrl, {
            clientId: `cts_c_${Math.random().toString(36).slice(2, 10)}`,
            clean: true,
            forceNativeWebSocket: true,
            connectTimeout: 6000,
            reconnectPeriod: 4000
          });
          const t = setTimeout(() => {
            try { c.end(true); } catch (_) {}
            reject(new Error('MQTT client timeout'));
          }, 6500);
          c.once('connect', () => {
            clearTimeout(t);
            resolve(c);
          });
          c.once('error', (err) => {
            clearTimeout(t);
            try { c.end(true); } catch (_) {}
            reject(err);
          });
        });

        if (lockedChannelKey && lockedChannelKey !== chKey) {
          try { client.end(true); } catch (_) {}
          return;
        }

        const mqttSend = (action, data) => {
          try {
            client.publish(upTopic, JSON.stringify({ action, peerId: clientPeerId, data }));
          } catch (_) {}
        };

        const chObj = {
          channelKey: chKey,
          room: {
            leave: () => {
              mqttSend('leave', {});
              try { client.end(true); } catch (_) {}
              return Promise.resolve();
            }
          },
          sendHello: (d) => mqttSend('hello', d),
          sendPing: (d) => mqttSend('ping', d),
          sendWish: (d) => mqttSend('wish', d),
          sendFw: (d) => mqttSend('fw', d)
        };

        client.on('message', (_topic, buf) => {
          let msg = null;
          try {
            msg = JSON.parse(buf.toString());
          } catch (_) {
            return;
          }
          if (!msg || typeof msg !== 'object') return;
          if (msg.to && msg.to !== clientPeerId) return;
          const data = msg.data;

          if (msg.action === 'sync' && data && typeof data === 'object') {
            lockPrimaryChannel(chKey);
            const nextVer = Number(data.version || 0);
            if (nextVer >= clientVersion && data.state) {
              clientVersion = nextVer;
              onSyncState?.(data.state, clientVersion);
            }
          } else if (msg.action === 'pong' && data && typeof data === 'object') {
            lockPrimaryChannel(chKey);
            const nextVer = Number(data.version || 0);
            if (data.state && nextVer > clientVersion) {
              clientVersion = nextVer;
              onSyncState?.(data.state, clientVersion);
            }
          } else if (msg.action === 'ack' && data && typeof data === 'object') {
            const msgId = String(data.msgId || '');
            const pending = pendingAckMap.get(msgId);
            if (pending) {
              clearTimeout(pending.timerId);
              pendingAckMap.delete(msgId);
              onAckSuccess?.(msgId, pending.actionName);
            }
          }
        });

        activeChannels.set(chKey, chObj);
        client.subscribe(downTopic, () => {
          sendHelloOnChannel(chObj);
          setTimeout(() => {
            if (!lockedChannelKey && activeChannels.has(chKey)) {
              sendHelloOnChannel(chObj);
            }
          }, 1500);
        });
      })
    );
  }

  async function leaveAllChannels() {
    clearTimeout(raceTimer);
    clearTimeout(connectTimeoutTimer);
    lockedChannelKey = null;
    const leaving = [];
    for (const ch of activeChannels.values()) {
      try {
        leaving.push(ch.room.leave());
      } catch (_) {}
    }
    activeChannels.clear();
    await Promise.allSettled(leaving);
  }

  async function connect() {
    if (isReconnecting) return;
    isReconnecting = true;
    setStatus('connecting');
    try {
      await leaveAllChannels();

      // 開啟同瀏覽器分頁即時通道（支援同機雙開測試；可用 ?notlocal=1 強制走遠端網路）
      const disableLocal = new URLSearchParams(window.location.search).has('notlocal');
      if (!disableLocal && typeof BroadcastChannel !== 'undefined') {
        const bc = new BroadcastChannel(`cts_room_${roomId}`);
        const clientPeerId = `bc-cli-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const bcSend = (action, data) => bc.postMessage({ action, data, from: clientPeerId });
        const chObj = {
          channelKey: 'local',
          room: { leave: () => { bcSend('leave', {}); bc.close(); return Promise.resolve(); } },
          sendHello: (d) => bcSend('hello', d),
          sendPing: (d) => bcSend('ping', d),
          sendWish: (d) => bcSend('wish', d),
          sendFw: (d) => bcSend('fw', d)
        };
        bc.onmessage = (ev) => {
          const msg = ev.data;
          if (!msg || msg.from === clientPeerId) return;
          if (msg.to && msg.to !== clientPeerId) return;
          const data = msg.data;
          if (msg.action === 'sync' && data && typeof data === 'object') {
            lockPrimaryChannel('local');
            const nextVer = Number(data.version || 0);
            if (nextVer >= clientVersion && data.state) {
              clientVersion = nextVer;
              onSyncState?.(data.state, clientVersion);
            }
          } else if (msg.action === 'pong' && data && typeof data === 'object') {
            lockPrimaryChannel('local');
            const nextVer = Number(data.version || 0);
            if (data.state && nextVer > clientVersion) {
              clientVersion = nextVer;
              onSyncState?.(data.state, clientVersion);
            }
          } else if (msg.action === 'ack' && data && typeof data === 'object') {
            const msgId = String(data.msgId || '');
            const pending = pendingAckMap.get(msgId);
            if (pending) {
              clearTimeout(pending.timerId);
              pendingAckMap.delete(msgId);
              onAckSuccess?.(msgId, pending.actionName);
            }
          }
        };
        activeChannels.set('local', chObj);
        sendHelloOnChannel(chObj);
      }

      // 立即平行開啟 Direct MQTT over WebSocket（無須 WebRTC 打洞，跨 4G/5G 與 Wi-Fi 最穩定）
      openDirectMqttClient().catch((err) => {
        console.warn('[Realtime] Client Direct MQTT 初始化失敗:', err);
      });

      openChannel('nostr').catch((err) => {
        console.warn('[Realtime] Client Nostr 通道初始化失敗:', err);
      });
      // 若 1.2 秒內尚未收到 sync，平行開啟 Trystero MQTT 備援通道
      raceTimer = setTimeout(() => {
        if (!lockedChannelKey) {
          openChannel('mqtt').catch((err) => {
            console.warn('[Realtime] Client MQTT 通道初始化失敗:', err);
          });
        }
      }, 1200);

      // 若 9 秒後仍未連上任何通道，提示使用者重連
      connectTimeoutTimer = setTimeout(() => {
        if (!lockedChannelKey) {
          setStatus('disconnected');
        }
      }, 9000);
    } catch (_) {
      setStatus('disconnected');
    } finally {
      isReconnecting = false;
    }
  }

  function getActiveSendFn(actionName) {
    const ch = lockedChannelKey
      ? activeChannels.get(lockedChannelKey)
      : activeChannels.values().next().value;
    if (!ch) return null;
    if (actionName === 'wish') return ch.sendWish;
    if (actionName === 'fw') return ch.sendFw;
    return null;
  }

  function scheduleRetry(msgId) {
    const item = pendingAckMap.get(msgId);
    if (!item) return;
    clearTimeout(item.timerId);
    item.timerId = setTimeout(async () => {
      const current = pendingAckMap.get(msgId);
      if (!current) return;
      if (current.retries >= 3) {
        pendingAckMap.delete(msgId);
        if (typeof onAckFailed === 'function') {
          onAckFailed(msgId, current.actionName);
        }
        return;
      }
      current.retries += 1;
      setStatus('connecting');
      await connect();
      const sendFn = getActiveSendFn(current.actionName);
      if (sendFn) {
        safeSend(sendFn, current.payload);
      }
      scheduleRetry(msgId);
    }, 2500);
  }

  function flushPendingQueue() {
    for (const [msgId, item] of pendingAckMap.entries()) {
      const sendFn = getActiveSendFn(item.actionName);
      if (sendFn) {
        safeSend(sendFn, item.payload);
      }
      scheduleRetry(msgId);
    }
  }

  function sendReliable(actionName, data) {
    const msgId = `m-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const payload = { ...data, msgId };
    pendingAckMap.set(msgId, {
      actionName,
      payload,
      retries: 0,
      timerId: null
    });

    const sendFn = getActiveSendFn(actionName);
    if (sendFn) {
      safeSend(sendFn, payload);
    }
    scheduleRetry(msgId);
    return msgId;
  }

  function startHeartbeat() {
    clearInterval(pingTimer);
    pingTimer = setInterval(() => {
      const meta = getParticipantMeta();
      for (const ch of activeChannels.values()) {
        safeSend(ch.sendPing, {
          clientVersion,
          participantId: meta.participantId,
          name: meta.name
        });
      }
    }, 4500);
  }

  function wakeSync() {
    if (document.hidden) return;
    if (activeChannels.size === 0 || currentStatus === 'disconnected') {
      connect();
      return;
    }
    for (const ch of activeChannels.values()) {
      sendHelloOnChannel(ch);
    }
  }

  function handleVisibility() {
    if (!document.hidden) wakeSync();
  }

  function handleOnline() {
    wakeSync();
  }

  function init() {
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);
    startHeartbeat();
    connect();
  }

  function destroy() {
    clearInterval(pingTimer);
    document.removeEventListener('visibilitychange', handleVisibility);
    window.removeEventListener('online', handleOnline);
    for (const item of pendingAckMap.values()) {
      clearTimeout(item.timerId);
    }
    pendingAckMap.clear();
    leaveAllChannels();
  }

  return {
    init,
    destroy,
    reconnect: connect,
    sendWish: (wishPayload) => sendReliable('wish', wishPayload),
    sendFirework: (fwPayload) => sendReliable('fw', fwPayload),
    notifyProfileUpdate: () => {
      for (const ch of activeChannels.values()) {
        sendHelloOnChannel(ch);
      }
    }
  };
}
