const express = require('express');
const { addonBuilder, getRouter } = require('stremio-addon-sdk');
const { getIPTVData, getCurrentProgram, clearCache } = require('./parser');
const { renderAdminHTML } = require('./admin');

// Variables de entorno en Render
const JSON_URL = process.env.JSON_URL || '';
const M3U_URL = process.env.M3U_URL || '';
const EPG_URL = process.env.EPG_URL || 'https://raw.githubusercontent.com/davidmuma/EPG_dobleM/master/guiaiptv.xml', https://www.tdtchannels.com/epg/TV.xml;
const ACESTREAM_ENGINE = process.env.ACESTREAM_ENGINE || 'https://mitv-nuvio.duckdns.org';
const ADMIN_PASS = process.env.ADMIN_PASS || 'guijo55';

function formatHour(dateInput) {
    if (!dateInput) return '';
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('es-ES', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Europe/Madrid'
    });
}

function buildProgressBar(start, stop, length = 12) {
    const now = Date.now();
    const s = new Date(start).getTime();
    const e = new Date(stop).getTime();

    if (isNaN(s) || isNaN(e) || e <= s) return '';

    const ratio = Math.max(0, Math.min(1, (now - s) / (e - s)));
    const filled = Math.round(ratio * length);
    const empty = length - filled;
    const pct = Math.round(ratio * 100);

    return `${'▓'.repeat(filled)}${'░'.repeat(empty)} ${pct}%`;
}

function formatLogoUrl(originalUrl) {
    if (!originalUrl) return 'https://via.placeholder.com/500x400/141414/FFFFFF?text=TV';
    if (originalUrl.includes('via.placeholder.com')) return originalUrl;

    const encoded = encodeURIComponent(originalUrl);
    return `https://wsrv.nl/?url=${encoded}&w=500&h=400&fit=contain&cbg=141414&pad=110`;
}

const manifest = {
    id: 'org.custom.iptv.epg',
    version: '1.5.0',
    name: 'Mis Canales TV + EPG',
    description: 'Canales IPTV agrupados (JSON / M3U / AceStream) con EPG',
    resources: ['catalog', 'meta', 'stream'],
    types: ['tv'],
    idPrefixes: ['iptv_'],
    catalogs: [
        {
            type: 'tv',
            id: 'todos_canales',
            name: 'TV',
            extra: [
                { name: 'genre', options: ['Deportes', 'Entretenimiento', 'General'] },
                { name: 'search', isRequired: false }
            ]
        }
    ]
};

const builder = new addonBuilder(manifest);

function slugifyGenre(genre) {
    return (genre || 'General')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '_');
}

builder.defineCatalogHandler(async ({ type, id, extra }) => {
    if (type !== 'tv' || id !== 'todos_canales') return { metas: [] };

    const { channels, epg } = await getIPTVData({ jsonUrl: JSON_URL, m3uUrl: M3U_URL, epgUrl: EPG_URL });
    let filtered = channels;

    if (extra && extra.genre) {
        filtered = filtered.filter(ch => (ch.genre || 'General').trim().toLowerCase() === extra.genre.toLowerCase());
    }

    if (extra && extra.search) {
        const query = extra.search.toLowerCase();
        filtered = filtered.filter(ch => ch.name.toLowerCase().includes(query));
    }

    const metas = filtered.map(ch => {
        const prog = getCurrentProgram(epg, ch.tvgId);
        const titleText = (prog && prog.now) ? prog.now : ch.name;

        const horaInicio = prog ? formatHour(prog.start) : '';
        const horaFin = prog ? formatHour(prog.stop) : '';
        const rango = (horaInicio && horaFin) ? ` (${horaInicio} - ${horaFin})` : '';
        const barra = prog ? buildProgressBar(prog.start, prog.stop, 12) : '';
        const nextHora = prog ? formatHour(prog.nextStart) : '';

        const descLines = [];
        if (prog && prog.now) {
            descLines.push(`🔴 AHORA${rango}: ${prog.now}`);
            if (barra) descLines.push(barra);
            if (prog.next && prog.next !== 'No disponible') {
                descLines.push(`⏭️ SIGUIENTE${nextHora ? ` (${nextHora})` : ''}: ${prog.next}`);
            } else {
                descLines.push(`⏭️ SIGUIENTE: No disponible`);
            }
        }
        descLines.push(`📡 Enlaces disponibles: ${ch.streams.length}`);

        return {
            id: ch.id,
            type: 'tv',
            name: titleText,
            poster: formatLogoUrl(ch.poster),
            posterShape: 'landscape',
            genres: [ch.genre],
            description: descLines.join('\n')
        };
    });

    return { metas };
});

builder.defineMetaHandler(async ({ type, id }) => {
    if (type !== 'tv') return { meta: null };

    const { channels, epg } = await getIPTVData({ jsonUrl: JSON_URL, m3uUrl: M3U_URL, epgUrl: EPG_URL });

    // Si el ID es una categoría (ej: iptv_cat_deportes)
    if (id.startsWith('iptv_cat_')) {
        const targetSlug = id.replace('iptv_cat_', '');
        const catChannels = channels.filter(ch => slugifyGenre(ch.genre) === targetSlug);
        if (!catChannels.length) return { meta: null };

        const genreName = (catChannels[0].genre || 'General').trim();

        const videos = catChannels.map(ch => {
            const prog = getCurrentProgram(epg, ch.tvgId);
            const horaInicio = prog ? formatHour(prog.start) : '';
            const horaFin = prog ? formatHour(prog.stop) : '';
            const rango = (horaInicio && horaFin) ? ` (${horaInicio} - ${horaFin})` : '';
            const barra = prog ? buildProgressBar(prog.start, prog.stop, 12) : '';

            const descParts = [];
            if (prog && prog.now) {
                descParts.push(`🔴${rango} ${prog.now}`);
                if (barra) descParts.push(barra);
            }
            descParts.push(`📡 Enlaces: ${ch.streams.length}`);

            return {
                id: ch.id,
                title: ch.name,
                thumbnail: formatLogoUrl(ch.poster),
                overview: descParts.join('\n')
            };
        });

        return {
            meta: {
                id,
                type: 'tv',
                name: genreName,
                poster: formatLogoUrl(catChannels.find(c => c.poster)?.poster || ''),
                posterShape: 'landscape',
                genres: [genreName],
                description: `📂 ${genreName} · ${catChannels.length} canales disponibles`,
                videos
            }
        };
    }

    // Si el ID es un canal individual (ej: al entrar desde el buscador)
    const channel = channels.find(ch => ch.id === id);
    if (!channel) return { meta: null };

    const prog = getCurrentProgram(epg, channel.tvgId);
    let description = `Canal: ${channel.name}\nCategoría: ${channel.genre}\nFuentes disponibles: ${channel.streams.length}`;

    if (prog) {
        const horaInicio = formatHour(prog.start);
        const horaFin = formatHour(prog.stop);
        const rango = (horaInicio && horaFin) ? ` (${horaInicio} - ${horaFin})` : '';
        const barra = buildProgressBar(prog.start, prog.stop, 12);
        const nextHora = formatHour(prog.nextStart);

        const lines = [`🔴 EN EMISIÓN${rango}: ${prog.now}`];
        if (barra) lines.push(barra);
        if (prog.desc) lines.push(`\n${prog.desc}`);
        if (prog.next && prog.next !== 'No disponible') {
            lines.push(`\n⏭️ A CONTINUACIÓN${nextHora ? ` (${nextHora})` : ''}: ${prog.next}`);
        } else {
            lines.push(`\n⏭️ A CONTINUACIÓN: No disponible`);
        }
        description = lines.join('\n');
    }

    return {
        meta: {
            id: channel.id,
            type: 'tv',
            name: channel.name,
            poster: formatLogoUrl(channel.poster),
            logo: channel.poster || '',
            background: channel.poster || '',
            posterShape: 'landscape',
            genres: [channel.genre],
            description
        }
    };
});

builder.defineStreamHandler(async ({ type, id }) => {
    if (type !== 'tv') return { streams: [] };

    const { channels } = await getIPTVData({ jsonUrl: JSON_URL, m3uUrl: M3U_URL, epgUrl: EPG_URL });
    const channel = channels.find(ch => ch.id === id);
    if (!channel || !channel.streams.length) return { streams: [] };

    const streams = [];

    for (const item of channel.streams) {
        const rawUrl = item.url.trim();
        const isAceHash = /^[a-f0-9]{40}$/i.test(rawUrl);

        if (rawUrl.startsWith('acestream://') || isAceHash) {
            const contentId = rawUrl.replace('acestream://', '');
            streams.push({
                name: 'AceStream',
                title: item.label,
                url: `${ACESTREAM_ENGINE}/ace/getstream?id=${contentId}`
            });
        } else {
            streams.push({
                name: 'IPTV Directo',
                title: item.label,
                url: rawUrl
            });
        }
    }

    return { streams };
});

const app = express();

function checkAdminAuth(req, res, next) {
    if (!ADMIN_PASS) return next();
    const auth = req.headers.authorization;
    if (!auth || !auth.startsWith('Basic ')) {
        res.set('WWW-Authenticate', 'Basic realm="Admin Panel"');
        return res.status(401).send('Autenticación requerida');
    }
    const creds = Buffer.from(auth.split(' ')[1], 'base64').toString().split(':');
    if (creds[1] === ADMIN_PASS) return next();
    res.set('WWW-Authenticate', 'Basic realm="Admin Panel"');
    return res.status(401).send('Contraseña incorrecta');
}

app.get('/admin', checkAdminAuth, async (req, res) => {
    const { channels } = await getIPTVData({ jsonUrl: JSON_URL, m3uUrl: M3U_URL, epgUrl: EPG_URL });
    const cleanChannels = channels.map(c => ({
        name: c.name,
        tvgId: c.tvgId,
        poster: c.poster,
        genre: c.genre,
        streams: c.streams
    }));
    const safeJson = JSON.stringify(cleanChannels).replace(/</g, '\\u003c');
    res.send(renderAdminHTML(safeJson));
});

app.get('/admin/check-stream', async (req, res) => {
    const streamUrl = (req.query.url || '').trim();
    if (!streamUrl || !/^https?:\/\//i.test(streamUrl)) {
        return res.status(400).json({ online: false, error: 'URL no válida' });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    try {
        const response = await fetch(streamUrl, {
            method: 'GET',
            signal: controller.signal
        });

        clearTimeout(timeout);
        if (response.body && typeof response.body.cancel === 'function') {
            await response.body.cancel().catch(() => {});
        }

        return res.json({
            online: response.ok,
            status: response.status,
            contentType: response.headers.get('content-type') || 'desconocido'
        });
    } catch (err) {
        clearTimeout(timeout);
        return res.json({
            online: false,
            error: err.name === 'AbortError' ? 'Tiempo de espera agotado (sin respuesta)' : err.message
        });
    }
});

app.get('/playlist.m3u', async (req, res) => {
    try {
        const { channels } = await getIPTVData({
            jsonUrl: JSON_URL,
            m3uUrl: M3U_URL,
            epgUrl: EPG_URL
        });

        const baseUrl = 'https://mitv-nuvio.duckdns.org';
        const epgHeaderUrl = 'https://raw.githubusercontent.com/davidmuma/EPG_dobleM/master/guiaiptv.xml';
        let m3u = `#EXTM3U url-tvg="${epgHeaderUrl}" \n\n`;

        channels.forEach(ch => {
            const logo = ch.poster || '';
            const group = ch.genre || 'General';
            const tvgId = ch.tvgId || ch.name || '';
            const name = ch.name || '';

            (ch.streams || []).forEach(s => {
                const rawUrl = (typeof s === 'string' ? s : s.url || '').trim();
                if (!rawUrl) return;

                let streamUrl = rawUrl;
                const isAceHash = /^[a-f0-9]{40}$/i.test(rawUrl);

                if (rawUrl.startsWith('acestream://')) {
                    const hash = rawUrl.replace('acestream://', '').trim();
                    streamUrl = `${baseUrl}/ace/getstream?id=${hash}`;
                } else if (isAceHash) {
                    streamUrl = `${baseUrl}/ace/getstream?id=${rawUrl}`;
                }

                m3u += `#EXTINF:-1 tvg-logo="${logo}" group-title="${group}" tvg-id="${tvgId}" ,${name}\n`;
                m3u += `${streamUrl}\n`;
            });
        });

        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        if (req.query.download === '1') {
            res.setHeader('Content-Disposition', 'attachment; filename="playlist.m3u"');
        }

        res.send(m3u);
    } catch (err) {
        console.error('Error generando M3U:', err);
        res.status(500).send('Error generando la lista M3U');
    }
});

app.get('/refresh', (req, res) => {
    clearCache();
    res.json({ ok: true, message: 'Caché borrada. Los nuevos datos se cargarán en la próxima petición.' });
});

app.use('/', getRouter(builder.getInterface()));

const PORT = process.env.PORT || 7000;
app.listen(PORT, () => {
    console.log(`Addon de Stremio activo en el puerto ${PORT}`);
    console.log(`Panel de administración disponible en /admin`);
});
