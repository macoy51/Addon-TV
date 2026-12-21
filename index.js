const express = require('express');
const { addonBuilder, getRouter } = require('stremio-addon-sdk');
const { getIPTVData, getCurrentProgram, clearCache } = require('./parser');
const { renderAdminHTML } = require('./admin');

// Variables de entorno en Render
const JSON_URL = process.env.JSON_URL || '';
const M3U_URL = process.env.M3U_URL || '';
const EPG_URL = process.env.EPG_URL || 'https://raw.githubusercontent.com/davidmuma/EPG_dobleM/master/guiaiptv.xml';
const ACESTREAM_ENGINE = process.env.ACESTREAM_ENGINE || 'https://mitv-nuvio.duckdns.org';
const ADMIN_PASS = process.env.ADMIN_PASS || 'guijo55'; // Opcional: protege /admin con contraseña

/**
 * Crea un lienzo 5:4 (500x400) con un margen de seguridad amplio (pad=110)
 * El logo queda en la "zona segura" central para que Nuvio nunca lo corte ni por los lados ni por arriba/abajo
 */
function formatLogoUrl(originalUrl) {
    if (!originalUrl) return 'https://via.placeholder.com/500x400/141414/FFFFFF?text=TV';
    if (originalUrl.includes('via.placeholder.com')) return originalUrl;

    const encoded = encodeURIComponent(originalUrl);
    // w=500, h=400 (proporción intermedia 5:4) + pad=110 (margen amplio en los 4 lados)
    return `https://wsrv.nl/?url=${encoded}&w=500&h=400&fit=contain&cbg=141414&pad=110`;
}

const manifest = {
    id: 'org.custom.iptv.epg',
    version: '1.2.0',
    name: 'Mis Canales TV + EPG',
    description: 'Canales IPTV agrupados (JSON / M3U / AceStream) con EPG',
    resources: ['catalog', 'meta', 'stream'],
    types: ['tv'],
    idPrefixes: ['iptv_'],
    catalogs: [
    {
        type: 'tv',
        id: 'todos_canales', // El catálogo que ya tienes
        name: 'TV',
        extra: [{ name: 'genre', options: ['General', 'Deportes', 'Cine', 'Nacionales'] }]
    },
]
};

const builder = new addonBuilder(manifest);

builder.defineCatalogHandler(async ({ type, id, extra }) => {
    if (type !== 'tv' || id !== 'todos_canales') return { metas: [] };

    const { channels, epg } = await getIPTVData({ jsonUrl: JSON_URL, m3uUrl: M3U_URL, epgUrl: EPG_URL });
    let filtered = channels;

    if (extra && extra.genre) {
        filtered = filtered.filter(ch => ch.genre.toLowerCase() === extra.genre.toLowerCase());
    }

    if (extra && extra.search) {
        const query = extra.search.toLowerCase();
        filtered = filtered.filter(ch => ch.name.toLowerCase().includes(query));
    }

    const metas = filtered.map(ch => {
        const prog = getCurrentProgram(epg, ch.tvgId);
        const titleText = (prog && prog.now) ? prog.now : ch.name;

        return {
            id: ch.id,
            type: 'tv',
            name: ch.name,
            poster: formatLogoUrl(ch.poster),
            posterShape: 'landscape',
            genres: [ch.genre],
            description: prog
                ? `🔴 AHORA: ${prog.now}\n⏭️ SIGUIENTE: ${prog.next}\n📡 Enlaces disponibles: ${ch.streams.length}`
                : `📡 Enlaces disponibles: ${ch.streams.length}`
        };
    });

    return { metas };
});

builder.defineMetaHandler(async ({ type, id }) => {
    if (type !== 'tv') return { meta: null };

    const { channels, epg } = await getIPTVData({ jsonUrl: JSON_URL, m3uUrl: M3U_URL, epgUrl: EPG_URL });
    const channel = channels.find(ch => ch.id === id);
    if (!channel) return { meta: null };

    const prog = getCurrentProgram(epg, channel.tvgId);
    let description = `Canal: ${channel.name}\nCategoría: ${channel.genre}\nFuentes disponibles: ${channel.streams.length}`;

    if (prog) {
        description = `🔴 EN EMISIÓN: ${prog.now}\n\n${prog.desc}\n\n⏭️ A CONTINUACIÓN: ${prog.next}`;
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
            description: description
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

// Servidor Express combinado (Addon Stremio + Panel /admin + /refresh)
const app = express();

// Middleware opcional de contraseña básica para /admin si ADMIN_PASS está configurada en Render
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
    // Escapar </script> por seguridad al incrustar JSON en HTML
    const safeJson = JSON.stringify(cleanChannels).replace(/</g, '\\u003c');
    res.send(renderAdminHTML(safeJson));
});

// Comprobador de estado de streams (evita errores CORS y corta la descarga tras leer la cabecera)
app.get('/admin/check-stream', async (req, res) => {
    const streamUrl = (req.query.url || '').trim();
    if (!streamUrl || !/^https?:\/\//i.test(streamUrl)) {
        return res.status(400).json({ online: false, error: 'URL no válida' });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000); // 8 segundos máx.

    try {
        const response = await fetch(streamUrl, {
            method: 'GET',
            signal: controller.signal
        });

        clearTimeout(timeout);
        // Cancelamos la descarga del cuerpo para no consumir ancho de banda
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
        
        // Cabecera exacta con salto de línea en blanco debajo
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
        
        // Solo fuerza descarga de archivo si se pide con ?download=1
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

// Montar las rutas oficiales de Stremio (/manifest.json, /catalog/..., /meta/..., /stream/...)
app.use('/', getRouter(builder.getInterface()));

const PORT = process.env.PORT || 7000;
app.listen(PORT, () => {
    console.log(`Addon de Stremio activo en el puerto ${PORT}`);
    console.log(`Panel de administración disponible en /admin`);
});
