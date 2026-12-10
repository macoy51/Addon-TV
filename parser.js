const fs = require('fs');
const path = require('path');
const fetch = require('node-fetch');
const { XMLParser } = require('fast-xml-parser');

let cache = {
    channels: [],
    epg: {},
    lastUpdated: 0
};

const CACHE_TTL = 1000 * 60 * 30; // Actualizar cada 30 minutos

/**
 * Normaliza la clave para agrupar canales repetidos por tvgId o nombre
 */
function getChannelKey(tvgId, name) {
    if (tvgId && tvgId.trim() !== '') {
        return `id_${tvgId.trim().toLowerCase()}`;
    }
    return `name_${name.trim().toLowerCase().replace(/\s+/g, '_')}`;
}

/**
 * Añade o fusiona un canal en el mapa general para evitar duplicados
 */
function mergeChannel(channelMap, incoming) {
    const key = getChannelKey(incoming.tvgId, incoming.name);

    if (!channelMap.has(key)) {
        channelMap.set(key, {
            id: `iptv_${channelMap.size + 1}`,
            tvgId: incoming.tvgId || '',
            name: incoming.name,
            poster: incoming.poster || '',
            genre: incoming.genre || 'General',
            streams: []
        });
    }

    const existing = channelMap.get(key);

    // Completar poster o tvgId si el primero no lo tenía
    if (!existing.poster && incoming.poster) existing.poster = incoming.poster;
    if (!existing.tvgId && incoming.tvgId) existing.tvgId = incoming.tvgId;

    // Añadir los nuevos streams evitando URLs exactamente repetidas
    for (const st of incoming.streams) {
        const alreadyExists = existing.streams.some(s => s.url === st.url);
        if (!alreadyExists && st.url) {
            existing.streams.push({
                label: st.label || `Opción ${existing.streams.length + 1}`,
                url: st.url.trim()
            });
        }
    }
}

/**
 * Carga canales desde el archivo local channels.json
 */
function loadLocalJSON(channelMap) {
    const localPath = path.join(__dirname, 'channels.json');
    if (!fs.existsSync(localPath)) return;

    try {
        const raw = fs.readFileSync(localPath, 'utf-8');
        const list = JSON.parse(raw);
        if (Array.isArray(list)) {
            for (const item of list) {
                mergeChannel(channelMap, {
                    name: item.name || 'Canal sin nombre',
                    tvgId: item.tvgId || '',
                    poster: item.poster || '',
                    genre: item.genre || 'General',
                    streams: Array.isArray(item.streams) ? item.streams : []
                });
            }
        }
    } catch (err) {
        console.error('Error leyendo channels.json local:', err.message);
    }
}

/**
 * Carga canales desde una URL externa que devuelva un JSON
 */
async function loadRemoteJSON(channelMap, jsonUrl) {
    if (!jsonUrl) return;
    try {
        const res = await fetch(jsonUrl);
        const list = await res.json();
        if (Array.isArray(list)) {
            for (const item of list) {
                mergeChannel(channelMap, {
                    name: item.name || 'Canal sin nombre',
                    tvgId: item.tvgId || '',
                    poster: item.poster || '',
                    genre: item.genre || 'General',
                    streams: Array.isArray(item.streams) ? item.streams : []
                });
            }
        }
    } catch (err) {
        console.error('Error descargando JSON remoto:', err.message);
    }
}

/**
 * Carga y agrupa canales desde una URL M3U
 */
async function loadRemoteM3U(channelMap, m3uUrl) {
    if (!m3uUrl) return;
    try {
        const res = await fetch(m3uUrl);
        const content = await res.text();
        const lines = content.split(/\r?\n/);
        let current = null;

        for (let i = 0; i < lines.length; i++) {
            const line = lines[i].trim();
            if (!line) continue;

            if (line.startsWith('#EXTINF:')) {
                const tvgIdMatch = line.match(/tvg-id="([^"]*)"/i);
                const tvgLogoMatch = line.match(/tvg-logo="([^"]*)"/i);
                const groupTitleMatch = line.match(/group-title="([^"]*)"/i);
                const commaIndex = line.lastIndexOf(',');
                const name = commaIndex !== -1 ? line.substring(commaIndex + 1).trim() : 'Canal sin nombre';

                current = {
                    tvgId: tvgIdMatch ? tvgIdMatch[1].trim() : '',
                    name: name,
                    poster: tvgLogoMatch ? tvgLogoMatch[1].trim() : '',
                    genre: groupTitleMatch ? groupTitleMatch[1].trim() : 'General',
                    streams: []
                };
            } else if (!line.startsWith('#') && current) {
                current.streams.push({
                    label: `${current.name} (M3U)`,
                    url: line
                });
                mergeChannel(channelMap, current);
                current = null;
            }
        }
    } catch (err) {
        console.error('Error descargando M3U remoto:', err.message);
    }
}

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
            if (!epgMap[channelId]) epgMap[channelId] = [];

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

async function getIPTVData({ jsonUrl, m3uUrl, epgUrl }) {
    const now = Date.now();
    if (cache.channels.length > 0 && (now - cache.lastUpdated) < CACHE_TTL) {
        return cache;
    }

    const channelMap = new Map();

    // 1. Cargar channels.json local
    loadLocalJSON(channelMap);
    // 2. Cargar JSON desde URL
    await loadRemoteJSON(channelMap, jsonUrl);
    // 3. Cargar M3U desde URL (fusionando repetidos)
    await loadRemoteM3U(channelMap, m3uUrl);

    const epg = await parseEPG(epgUrl);

    cache = {
        channels: Array.from(channelMap.values()),
        epg,
        lastUpdated: now
    };
    return cache;
}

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
