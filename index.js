const { addonBuilder, serveHTTP } = require('stremio-addon-sdk');
const { getIPTVData, getCurrentProgram } = require('./parser');

// Variables de entorno en Render (puedes dejar vacías las que no uses)
const JSON_URL = process.env.JSON_URL || '';
const M3U_URL = process.env.M3U_URL || '';
const EPG_URL = process.env.EPG_URL || 'https://raw.githubusercontent.com/davidmuma/EPG_dobleM/master/guiaiptv.xml';
const ACESTREAM_ENGINE = process.env.ACESTREAM_ENGINE || 'http://127.0.0.1:6878';

const manifest = {
    id: 'org.custom.iptv.epg',
    version: '1.1.0',
    name: 'Mis Canales TV + EPG',
    description: 'Canales IPTV agrupados (JSON / M3U / AceStream) con EPG',
    resources: ['catalog', 'meta', 'stream'],
    types: ['tv'],
    idPrefixes: ['iptv_'],
    catalogs: [
        {
            type: 'tv',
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
    if (type !== 'tv' || id !== 'iptv_catalog') return { metas: [] };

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
            type: 'tv',
            name: ch.name,
            poster: ch.poster || 'https://via.placeholder.com/300x450.png?text=TV',
            posterShape: 'square',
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
            poster: channel.poster || 'https://via.placeholder.com/300x450.png?text=TV',
            background: channel.poster || '',
            posterShape: 'square',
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

        // Detecta si empieza por acestream:// o si es directamente un hash hexadecimal de 40 caracteres
        const isAceHash = /^[a-f0-9]{40}$/i.test(rawUrl);

        if (rawUrl.startsWith('acestream://') || isAceHash) {
            const contentId = rawUrl.replace('acestream://', '');
            streams.push({
                name: 'AceStream (Motor)',
                title: `${item.label}\n[Reproducir en Stremio]`,
                url: `${ACESTREAM_ENGINE}/ace/getstream?id=${contentId}`
            });
            streams.push({
                name: 'AceStream (App)',
                title: `${item.label}\n[Abrir App externa]`,
                externalUrl: `acestream://${contentId}`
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

const PORT = process.env.PORT || 7000;
serveHTTP(builder.getInterface(), { port: PORT });
console.log(`Addon de Stremio corriendo en el puerto ${PORT}`);
