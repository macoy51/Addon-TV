const { addonBuilder, serveHTTP } = require('stremio-addon-sdk');
const { getIPTVData, getCurrentProgram } = require('./parser');

// Variables de entorno (configúralas en Render o aquí mismo para pruebas locales)
const M3U_URL = process.env.M3U_URL || 'https://pastebin.com/raw/9Snz9p2f';
const EPG_URL = process.env.EPG_URL || 'https://raw.githubusercontent.com/davidmuma/EPG_dobleM/master/guiaiptv.xml';
// Dirección de tu motor AceStream local (por defecto en PC/Android es 127.0.0.1:6878)
const ACESTREAM_ENGINE = process.env.ACESTREAM_ENGINE || 'http://127.0.0.1:6878';

const manifest = {
    id: 'org.custom.iptv.epg',
    version: '1.0.0',
    name: 'Mis Canales TV + EPG',
    description: 'Canales IPTV (M3U / AceStream) con guía EPG integrada',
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

// 1. CATÁLOGO: Lista todos los canales y permite filtrar por grupo o búsqueda
builder.defineCatalogHandler(async ({ type, id, extra }) => {
    if (type !== 'tv' || id !== 'iptv_catalog') return { metas: [] };

    const { channels, epg } = await getIPTVData(M3U_URL, EPG_URL);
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
            description: prog ? `🔴 AHORA: ${prog.now}\n⏭️ SIGUIENTE: ${prog.next}` : 'Sin información EPG'
        };
    });

    return { metas };
});

// 2. METADATOS: Muestra la sinopsis completa del programa actual al entrar al canal
builder.defineMetaHandler(async ({ type, id }) => {
    if (type !== 'tv') return { meta: null };

    const { channels, epg } = await getIPTVData(M3U_URL, EPG_URL);
    const channel = channels.find(ch => ch.id === id);
    if (!channel) return { meta: null };

    const prog = getCurrentProgram(epg, channel.tvgId);
    let description = `Canal: ${channel.name}\nCategoría: ${channel.genre}`;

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

// 3. STREAM: Devuelve el enlace listo para reproducir (M3U8, TS, MP4 o AceStream)
builder.defineStreamHandler(async ({ type, id }) => {
    if (type !== 'tv') return { streams: [] };

    const { channels } = await getIPTVData(M3U_URL, EPG_URL);
    const channel = channels.find(ch => ch.id === id);
    if (!channel || !channel.url) return { streams: [] };

    const streams = [];
    const rawUrl = channel.url.trim();

    // Soporte para enlaces acestream://
    if (rawUrl.startsWith('acestream://')) {
        const contentId = rawUrl.replace('acestream://', '');
        streams.push({
            name: 'AceStream (Motor Local)',
            title: `${channel.name} [AceStream HTTP]`,
            // Convierte el hash de AceStream a stream HTTP reproducible por Stremio
            url: `${ACESTREAM_ENGINE}/ace/getstream?id=${contentId}`
        });
        streams.push({
            name: 'AceStream (Externo)',
            title: `Abrir en App AceStream externa`,
            externalUrl: rawUrl
        });
    } else {
        // Soporte para HTTP, HTTPS, M3U8, TS, MP4
        streams.push({
            name: 'IPTV Directo',
            title: `${channel.name} (En vivo)`,
            url: rawUrl
        });
    }

    return { streams };
});

// Iniciar servidor compatible con Render (usa process.env.PORT)
const PORT = process.env.PORT || 7000;
serveHTTP(builder.getInterface(), { port: PORT });
console.log(`Addon de Stremio corriendo en el puerto ${PORT}`);
