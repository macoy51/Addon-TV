const fetch = require('node-fetch');
const { XMLParser } = require('fast-xml-parser');

// Caché en memoria para no descargar los archivos en cada clic
let cache = {
    channels: [],
    epg: {},
    lastUpdated: 0
};

const CACHE_TTL = 1000 * 60 * 60; // Actualizar cada 1 hora

/**
 * Parsea el contenido de una lista M3U
 */
function parseM3U(content) {
    const lines = content.split(/\r?\n/);
    const channels = [];
    let currentChannel = null;

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;

        if (line.startsWith('#EXTINF:')) {
            // Extraer atributos mediante expresiones regulares
            const tvgIdMatch = line.match(/tvg-id="([^"]*)"/i);
            const tvgLogoMatch = line.match(/tvg-logo="([^"]*)"/i);
            const groupTitleMatch = line.match(/group-title="([^"]*)"/i);
            
            // El nombre del canal siempre va después de la última coma
            const commaIndex = line.lastIndexOf(',');
            const name = commaIndex !== -1 ? line.substring(commaIndex + 1).trim() : 'Canal sin nombre';

            currentChannel = {
                id: `iptv_${channels.length + 1}`,
                tvgId: tvgIdMatch ? tvgIdMatch[1].trim() : '',
                name: name,
                poster: tvgLogoMatch ? tvgLogoMatch[1].trim() : '',
                genre: groupTitleMatch ? groupTitleMatch[1].trim() : 'General',
                url: ''
            };
        } else if (!line.startsWith('#') && currentChannel) {
            currentChannel.url = line;
            channels.push(currentChannel);
            currentChannel = null;
        }
    }
    return channels;
}

/**
 * Convierte fechas formato XMLTV (YYYYMMDDHHMMSS +0000) a objeto Date
 */
function parseXMLTVDate(dateStr) {
    if (!dateStr || dateStr.length < 14) return null;
    const year = parseInt(dateStr.substring(0, 4), 10);
    const month = parseInt(dateStr.substring(4, 6), 10) - 1;
    const day = parseInt(dateStr.substring(6, 8), 10);
    const hour = parseInt(dateStr.substring(8, 10), 10);
    const min = parseInt(dateStr.substring(10, 12), 10);
    const sec = parseInt(dateStr.substring(12, 14), 10);
    return new Date(Date.UTC(year, month, day, hour, min, sec));
}

/**
 * Descarga y procesa el archivo XMLTV de la EPG
 */
async function parseEPG(epgUrl) {
    if (!epgUrl) return {};
    try {
        const res = await fetch(epgUrl);
        const xmlText = await res.text();
        const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' });
        const jsonObj = parser.parse(xmlText);

        const programmes = jsonObj?.tv?.programme || [];
        const epgMap = {};

        for (const prog of programmes) {
            const channelId = prog['@_channel'];
            if (!channelId) continue;

            if (!epgMap[channelId]) {
                epgMap[channelId] = [];
            }

            const title = typeof prog.title === 'object' ? prog.title['#text'] : prog.title;
            const desc = typeof prog.desc === 'object' ? prog.desc['#text'] : prog.desc;

            epgMap[channelId].push({
                start: parseXMLTVDate(prog['@_start']),
                stop: parseXMLTVDate(prog['@_stop']),
                title: title || 'Sin título',
                desc: desc || ''
            });
        }
        return epgMap;
    } catch (error) {
        console.error('Error cargando EPG:', error.message);
        return {};
    }
}

/**
 * Obtiene los datos actualizados o desde caché
 */
async function getIPTVData(m3uUrl, epgUrl) {
    const now = Date.now();
    if (cache.channels.length > 0 && (now - cache.lastUpdated) < CACHE_TTL) {
        return cache;
    }

    console.log('Descargando lista M3U y EPG...');
    const m3uRes = await fetch(m3uUrl);
    const m3uText = await m3uRes.text();
    const channels = parseM3U(m3uText);
    const epg = await parseEPG(epgUrl);

    cache = {
        channels,
        epg,
        lastUpdated: now
    };
    return cache;
}

/**
 * Busca qué programa se emite ahora y cuál sigue
 */
function getCurrentProgram(epgMap, tvgId) {
    if (!tvgId || !epgMap[tvgId]) return null;
    const now = new Date();
    const programs = epgMap[tvgId];

    for (let i = 0; i < programs.length; i++) {
        const p = programs[i];
        if (p.start && p.stop && now >= p.start && now <= p.stop) {
            const next = programs[i + 1] ? programs[i + 1].title : 'No disponible';
            return {
                now: p.title,
                desc: p.desc,
                next: next
            };
        }
    }
    return null;
}

module.exports = { getIPTVData, getCurrentProgram };
