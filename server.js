const http = require('http');

const PORT = process.env.PORT || 8080;
const SECRET_TOKEN = process.env.SECRET_TOKEN || 'change-me-to-a-long-random-string';

const online = new Map();
const messages = []; // { id, userId, name, text, ts }
let msgId = 1;

function parseQuery(url) {
    const query = {};
    const index = url.indexOf('?');
    if (index !== -1) {
        const parts = url.slice(index + 1).split('&');
        for (const part of parts) {
            const [key, value] = part.split('=');
            if (key && value) query[decodeURIComponent(key)] = decodeURIComponent(value);
        }
    }
    return query;
}

function readBody(req) {
    return new Promise((resolve) => {
        let body = '';
        req.on('data', chunk => body += chunk);
        req.on('end', () => resolve(body));
    });
}

setInterval(() => {
    const now = Date.now();
    for (const [uid, info] of online.entries()) {
        if (now - info.lastPing > 15000) {
            online.delete(uid);
        }
    }
    while (messages.length > 200) messages.shift();
}, 5000);

const server = http.createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

    if (req.method === 'OPTIONS') {
        res.writeHead(204);
        return res.end();
    }

    const query = parseQuery(req.url);

    if (req.url.startsWith('/health')) {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        return res.end('OK');
    }

    if (req.url.startsWith('/poll')) {
        const { userId, name, token, since } = query;
        if (token !== SECRET_TOKEN) {
            res.writeHead(401);
            return res.end('Invalid token');
        }
        if (userId) {
            online.set(userId, { userId: userId, name: name || 'Unknown', lastPing: Date.now() });
        }
        const sinceNum = Number(since) || 0;
        const newMsgs = messages.filter(m => m.id > sinceNum);
        const list = Array.from(online.values()).map(o => ({ userId: o.userId, name: o.name }));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ code: 200, data: list, messages: newMsgs }));
    }

    if (req.url.startsWith('/send') && req.method === 'POST') {
        const body = await readBody(req);
        let payload = {};
        try { payload = JSON.parse(body); } catch (e) {}

        if (payload.token !== SECRET_TOKEN) {
            res.writeHead(401);
            return res.end('Invalid token');
        }

        const text = String(payload.text || '').slice(0, 300);
        if (!text || !payload.userId) {
            res.writeHead(400);
            return res.end('Bad request');
        }

        const msg = {
            id: msgId++,
            userId: String(payload.userId),
            name: String(payload.name || 'Unknown'),
            text: text,
            ts: Date.now(),
        };
        messages.push(msg);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ code: 200, message: msg }));
    }

    if (req.url.startsWith('/leave')) {
        const { userId } = query;
        if (userId && online.has(userId)) online.delete(userId);
        res.writeHead(200);
        return res.end('OK');
    }

    res.writeHead(404);
    res.end('Not Found');
});

server.listen(PORT, () => {
    console.log(`Relay rodando na porta ${PORT}`);
});
