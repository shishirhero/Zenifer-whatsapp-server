const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json());

const BRAND_NAME = 'Zenifer inc';
const SERVER_COUNT = 15;

// In-memory state for 15 server slots
const servers = Array.from({ length: SERVER_COUNT }, (_, i) => ({
  id: i + 1,
  name: `${BRAND_NAME} Node-${String(i + 1).padStart(2, '0')}`,
  status: 'STANDBY',
  phone: null,
  lastMentionCount: 0,
  updatedAt: new Date().toISOString(),
}));

const logs = [];

function pushLog(level, message) {
  const entry = {
    time: new Date().toLocaleTimeString(),
    level,
    message,
  };
  logs.unshift(entry);
  if (logs.length > 100) logs.pop();
  io.emit('log', entry);
}

/**
 * Mention Member System helper for WhatsApp (e.g., Baileys sock)
 * @param {object} sock - Connected WhatsApp socket instance
 * @param {string} groupJid - Target group JID (e.g., 123456@g.us)
 * @param {string} text - Base message text
 * @param {string[]} [targetJids] - Optional specific member JIDs; if empty, mentions all participants
 */
async function sendMentionAll(sock, groupJid, text, targetJids = []) {
  let mentions = targetJids;
  if (!mentions.length && sock?.groupMetadata) {
    const meta = await sock.groupMetadata(groupJid);
    mentions = (meta.participants || []).map((p) => p.id);
  }
  const mentionTags = mentions.map((jid) => `@${jid.split('@')[0]}`).join(' ');
  const payload = {
    text: `${text}\n\n${mentionTags}`.trim(),
    mentions,
  };
  if (sock?.sendMessage) {
    await sock.sendMessage(groupJid, payload);
  }
  return payload;
}

// API: Trigger mention broadcast on a server slot
app.post('/api/mention', async (req, res) => {
  const { serverId = 1, groupJid, message = 'Attention everyone', members = [] } = req.body;
  const slot = servers.find((s) => s.id === Number(serverId));
  if (!slot) return res.status(404).json({ error: 'Server slot not found' });

  const resolvedMembers = members.length
    ? members
    : ['919000000001@s.whatsapp.net', '919000000002@s.whatsapp.net', '919000000003@s.whatsapp.net'];

  slot.lastMentionCount = resolvedMembers.length;
  slot.updatedAt = new Date().toISOString();

  pushLog('MENTION', `[${BRAND_NAME}] Slot #${slot.id} queued mention for ${resolvedMembers.length} members in ${groupJid || 'demo-group'}`);
  io.emit('servers', servers);

  res.json({
    ok: true,
    brand: BRAND_NAME,
    serverId: slot.id,
    groupJid: groupJid || 'demo-group',
    mentionsCount: resolvedMembers.length,
    preview: `${message} ${resolvedMembers.map((j) => `@${j.split('@')[0]}`).join(' ')}`,
  });
});

// API: Toggle slot status
app.post('/api/servers/:id/toggle', (req, res) => {
  const slot = servers.find((s) => s.id === Number(req.params.id));
  if (!slot) return res.status(404).json({ error: 'Not found' });
  slot.status = slot.status === 'ONLINE' ? 'STANDBY' : 'ONLINE';
  slot.updatedAt = new Date().toISOString();
  pushLog('SYSTEM', `Slot #${slot.id} switched to ${slot.status}`);
  io.emit('servers', servers);
  res.json(slot);
});

// Multi-dashboard UI
app.get('/', (req, res) => {
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${BRAND_NAME} — Multi-Dashboard</title>
  <style>
    :root {
      --bg: #070b14;
      --panel: #0e1626;
      --border: #1e2d4a;
      --accent: #00e5ff;
      --accent2: #8b5cf6;
      --ok: #10b981;
      --text: #e6f1ff;
      --muted: #7f93b0;
    }
    * { box-sizing: border-box; font-family: system-ui, -apple-system, sans-serif; }
    body { margin: 0; background: radial-gradient(circle at top, #111d36, var(--bg) 60%); color: var(--text); padding: 16px; }
    header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 16px; padding: 14px 18px; background: var(--panel); border: 1px solid var(--border); border-radius: 14px; }
    .brand { font-size: 1.25rem; font-weight: 800; letter-spacing: 0.06em; background: linear-gradient(90deg, var(--accent), var(--accent2)); -webkit-background-clip: text; -webkit-text-fill-color: transparent; }
    .dash-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 14px; }
    .card { background: var(--panel); border: 1px solid var(--border); border-radius: 14px; padding: 14px; }
    .card h2 { margin: 0 0 10px; font-size: 0.95rem; color: var(--accent); text-transform: uppercase; letter-spacing: 0.05em; }
    .kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
    .kpi { background: #090f1c; border: 1px solid var(--border); border-radius: 10px; padding: 10px; text-align: center; }
    .kpi b { display: block; font-size: 1.2rem; color: #fff; }
    .kpi span { font-size: 0.72rem; color: var(--muted); }
    .servers { display: grid; grid-template-columns: repeat(auto-fill, minmax(135px, 1fr)); gap: 8px; }
    .slot { background: #090f1c; border: 1px solid var(--border); border-radius: 10px; padding: 10px; font-size: 0.8rem; }
    .slot .st { font-weight: 700; font-size: 0.7rem; }
    .ONLINE { color: var(--ok); }
    .STANDBY { color: var(--muted); }
    input, textarea, select, button { width: 100%; margin-top: 6px; padding: 9px 10px; border-radius: 8px; border: 1px solid var(--border); background: #080d18; color: var(--text); font-size: 0.88rem; }
    button { cursor: pointer; font-weight: 700; background: linear-gradient(90deg, #0284c7, var(--accent2)); border: none; color: #fff; }
    .slot button { padding: 5px; font-size: 0.72rem; }
    .logs { max-height: 240px; overflow-y: auto; font-family: ui-monospace, monospace; font-size: 0.78rem; display: flex; flex-direction: column; gap: 6px; }
    .log-row { padding: 6px 8px; border-radius: 6px; background: #090f1c; border-left: 3px solid var(--accent); }
  </style>
</head>
<body>
  <header>
    <div class="brand">${BRAND_NAME} // 15-SERVER MULTI-DASHBOARD</div>
    <div style="font-size:0.82rem;color:var(--muted)">Theme: Midnight Cyan-Violet</div>
  </header>

  <div class="dash-grid">
    <section class="card">
      <h2>1. Overview Dashboard</h2>
      <div class="kpis">
        <div class="kpi"><b id="kpiTotal">15</b><span>Total Nodes</span></div>
        <div class="kpi"><b id="kpiOnline">0</b><span>Online</span></div>
        <div class="kpi"><b id="kpiMentions">0</b><span>Mentions</span></div>
      </div>
    </section>

    <section class="card">
      <h2>2. Mention Member Controller</h2>
      <form id="mentionForm">
        <select id="serverId">${servers.map((s) => `<option value="${s.id}">Node #${s.id}</option>`).join('')}</select>
        <input id="groupJid" placeholder="Group JID (e.g. 120363000@g.us)" />
        <textarea id="message" rows="2" placeholder="Message text before @mentions">Zenifer inc broadcast</textarea>
        <input id="members" placeholder="Optional JIDs comma-separated (blank = all members)" />
        <button type="submit">Send Mention System</button>
      </form>
    </section>

    <section class="card" style="grid-column: 1 / -1;">
      <h2>3. All Servers Status Dashboard</h2>
      <div class="servers" id="serverGrid"></div>
    </section>

    <section class="card" style="grid-column: 1 / -1;">
      <h2>4. Live Console Dashboard</h2>
      <div class="logs" id="logs"></div>
    </section>
  </div>

  <script src="/socket.io/socket.io.js"></script>
  <script>
    const socket = io();
    let currentServers = ${JSON.stringify(servers)};
    let totalMentions = 0;

    function renderServers(list) {
      currentServers = list;
      const grid = document.getElementById('serverGrid');
      grid.innerHTML = list.map(s => \`
        <div class="slot">
          <div><b>#\${s.id}</b> <span class="st \${s.status}">\${s.status}</span></div>
          <div style="color:var(--muted);margin:3px 0">Mentions: \${s.lastMentionCount}</div>
          <button onclick="toggleSlot(\${s.id})">Toggle</button>
        </div>
      \`).join('');
      document.getElementById('kpiOnline').textContent = list.filter(x => x.status === 'ONLINE').length;
    }

    async function toggleSlot(id) {
      await fetch('/api/servers/' + id + '/toggle', { method: 'POST' });
    }

    document.getElementById('mentionForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const membersRaw = document.getElementById('members').value.trim();
      const members = membersRaw ? membersRaw.split(',').map(x => x.trim()).filter(Boolean) : [];
      const res = await fetch('/api/mention', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serverId: Number(document.getElementById('serverId').value),
          groupJid: document.getElementById('groupJid').value.trim(),
          message: document.getElementById('message').value.trim(),
          members
        })
      });
      const data = await res.json();
      if (data.ok) {
        totalMentions += data.mentionsCount;
        document.getElementById('kpiMentions').textContent = totalMentions;
      }
    });

    function appendLog(entry) {
      const el = document.createElement('div');
      el.className = 'log-row';
      el.textContent = \`[\${entry.time}] [\${entry.level}] \${entry.message}\`;
      document.getElementById('logs').prepend(el);
    }

    socket.on('servers', renderServers);
    socket.on('log', appendLog);
    renderServers(currentServers);
  </script>
</body>
</html>`);
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`${BRAND_NAME} multi-dashboard running on port ${PORT}`);
});
