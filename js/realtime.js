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
      peerCount: connectedPeers.size,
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
      setupChannel('nostr', NOSTR_URLS, APP_ID_NOSTR).catch(() => null),
      setupChannel('mqtt', MQTT_URLS, APP_ID_MQTT).catch(() => null)
    ];
    const results = await Promise.all(tasks);
    channels = results.filter(Boolean);

    // 同瀏覽器多開分頁即時通道（支援同機測試與離線雙開）
    if (typeof BroadcastChannel !== 'undefined' && !isDestroyed) {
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

    emitPresence();
    return channels.length > 0;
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

  async function leaveAllChannels() {
    clearTimeout(raceTimer);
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

      // 開啟同瀏覽器分頁即時通道（支援同機雙開測試）
      if (typeof BroadcastChannel !== 'undefined') {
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

      openChannel('nostr').catch(() => {});
      // 若 1.2 秒內尚未收到 sync，平行開啟備援通道
      raceTimer = setTimeout(() => {
        if (!lockedChannelKey) {
          openChannel('mqtt').catch(() => {});
        }
      }, 1200);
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
