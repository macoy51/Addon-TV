const express = require('express');
const { addonBuilder, getRouter } = require('stremio-addon-sdk');
const { getIPTVData, getCurrentProgram, clearCache } = require('./parser');
const { renderAdminHTML } = require('./admin');

// Variables de entorno en Render
const JSON_URL = process.env.JSON_URL || '';
const M3U_URL = process.env.M3U_URL || '';
const EPG_URL = process.env.EPG_URL || 'https://raw.githubusercontent.com/davidmuma/EPG_dobleM/master/guiaiptv.xml';
const ACESTREAM_ENGINE = process.env.ACESTREAM_ENGINE || 'http://127.0.0.1:6878';
const ADMIN_PASS = process.env.ADMIN_PASS || ''; // Opcional: protege /admin con contraseña

function formatLogoUrl(originalUrl) {
    if (!originalUrl) return 'https://via.placeholder.com/400x225/141414/FFFFFF?text=TV';
    if (originalUrl.includes('via.placeholder.com')) return originalUrl;
    const encoded = encodeURIComponent(originalUrl);
    return `https://wsrv.nl/?url=${encoded}&w=400&h=225&fit=contain&cbg=141414&pad=30`;
}

const manifest = {
    id: 'org.custom.iptv.epg',
    version: '1.3.0', // Subimos versión para que Stremio/Nuvio actualicen la estructura
    name: 'Mis Canales TV + EPG',
    description: 'Canales IPTV agrupados (JSON / M3U / AceStream) con EPG',
    resources: ['catalog', 'meta', 'stream'],
    types: ['movie'], // Cambiado de 'tv' a 'movie' para evitar auto-play
    idPrefixes: ['iptv_'],
    catalogs: [
        {
            type: 'movie', // Cambiado de 'tv' a 'movie'
            id: 'iptv_catalog',
            name: 'Canales TV',
            extra: [
                { name: 'genre', isRequired: false },
                { name: 'search', isRequired: false }
            ]
        }
    ]
};

const builder = new addonBuilder(manifest);

builder.defineCatalogHandler(async ({ type, id, extra }) => {
    if (type !== 'movie' || id !== 'iptv_catalog') return { metas: [] };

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
        return {
            id: ch.id,
            type: 'movie', // Cambiado a 'movie'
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
    if (type !== 'movie') return { meta: null };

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
            type: 'movie', // Cambiado a 'movie'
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
    if (type !== 'movie') return { streams: [] };

    const { channels } = await getIPTVData({ jsonUrl: JSON_URL, m3uUrl: M3U_URL, epgUrl: EPG_URL });
    const channel = channels.find(ch => ch.id === id);
    if (!channel || !channel.streams.length) return { streams: [] };

    const streams = [];

    channel.streams.forEach((item, index) => {
        const rawUrl = item.url.trim();
        const isAceHash = /^[a-f0-9]{40}$/i.test(rawUrl);

        // Asignar un bingeGroup distinto a cada enlace evita que el reproductor los agrupe o auto-seleccione
        const hints = {
            bingeGroup: `${channel.id}_stream_${index}_${Date.now()}`
        };

        if (rawUrl.startsWith('acestream://') || isAceHash) {
            const contentId = rawUrl.replace('acestream://', '');
            streams.push({
                name: 'AceStream',
                title: item.label,
                url: `${ACESTREAM_ENGINE}/ace/getstream?id=${contentId}`,
                behaviorHints: hints
            });
        } else {
            streams.push({
                name: 'IPTV Directo',
                title: item.label,
                url: rawUrl,
                behaviorHints: hints
            });
        }
    });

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
