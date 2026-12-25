const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const fetch = require('node-fetch');
const { XMLParser } = require('fast-xml-parser');

let cache = {
    channels: [],
    epg: {},
    lastUpdated: 0
};

const CACHE_TTL = 1000 * 60 * 30; // 30 minutos

function getChannelKey(tvgId, name) {
    if (tvgId && tvgId.trim() !== '') {
        return `id_${tvgId.trim().toLowerCase()}`;
    }
    return `name_${name.trim().toLowerCase().replace(/\s+/g, '_')}`;
}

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
    if (!existing.poster && incoming.poster) existing.poster = incoming.poster;
    if (!existing.tvgId && incoming.tvgId) existing.tvgId = incoming.tvgId;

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

/**
 * Parsea fechas XMLTV respetando el offset horario (ej: "20261210200000 +0100")
 */
function parseXMLTVDate(dateStr) {
    if (!dateStr || dateStr.length < 14) return null;
    const year = parseInt(dateStr.substring(0, 4), 10);
    const month = parseInt(dateStr.substring(4, 6), 10) - 1;
    const day = parseInt(dateStr.substring(6, 8), 10);
    const hour = parseInt(dateStr.substring(8, 10), 10);
    const min = parseInt(dateStr.substring(10, 12), 10);
    const sec = parseInt(dateStr.substring(12, 14), 10);

    let timestamp = Date.UTC(year, month, day, hour, min, sec);

    const tzMatch = dateStr.match(/([+-])(\d{2})(\d{2})/);
    if (tzMatch) {
        const sign = tzMatch[1] === '+' ? -1 : 1;
        const offsetHours = parseInt(tzMatch[2], 10);
        const offsetMins = parseInt(tzMatch[3], 10);
        timestamp += sign * ((offsetHours * 60 + offsetMins) * 60 * 1000);
    }

    return new Date(timestamp);
}

/**
 * Descarga y procesa una o varias URLs XML / XML.GZ separadas por comas
 */
async function parseEPG(epgUrlInput) {
    const urls = Array.isArray(epgUrlInput)
        ? epgUrlInput.map(u => String(u || '').trim()).filter(Boolean)
        : String(epgUrlInput || '').split(',').map(u => u.trim()).filter(Boolean);

    if (urls.length === 0) {
        console.log('AVISO EPG: La variable EPG_URL está vacía.');
        return {};
    }

    const parser = new XMLParser({
        ignoreAttributes: false,
        attributeNamePrefix: '@_',
        isArray: (name) => name === 'programme'
    });

    const epgMap = {};
    let totalProgrammes = 0;

    for (const url of urls) {
        try {
            console.log(`Descargando EPG desde: ${url}`);
            const res = await fetch(url);
            if (!res.ok) {
                throw new Error(`HTTP ${res.status} - ${res.statusText}`);
            }

            const buffer = await res.buffer();
            let xmlText = '';

            if ((buffer[0] === 0x1f && buffer[1] === 0x8b) || url.toLowerCase().endsWith('.gz')) {
                console.log('Archivo EPG comprimido (.gz) detectado, descomprimiendo...');
                xmlText = zlib.gunzipSync(buffer).toString('utf-8');
            } else {
                xmlText = buffer.toString('utf-8');
            }

            const jsonObj = parser.parse(xmlText);
            const programmes = jsonObj?.tv?.programme || [];

            const localMap = {};
            for (const prog of programmes) {
                const rawChannelId = prog['@_channel'];
                if (!rawChannelId) continue;

                const key = String(rawChannelId).trim().toLowerCase();
                if (!localMap[key]) localMap[key] = [];

                const title = typeof prog.title === 'object' ? prog.title['#text'] : prog.title;
                const desc = typeof prog.desc === 'object' ? prog.desc['#text'] : prog.desc;

                localMap[key].push({
                    start: parseXMLTVDate(prog['@_start']),
                    stop: parseXMLTVDate(prog['@_stop']),
                    title: title || 'Sin título',
                    desc: desc || ''
                });
            }

            let addedChannels = 0;
            for (const [key, progs] of Object.entries(localMap)) {
                if (!epgMap[key]) {
                    progs.sort((a, b) => (a.start?.getTime() || 0) - (b.start?.getTime() || 0));
                    epgMap[key] = progs;
                    totalProgrammes += progs.length;
                    addedChannels++;
                }
            }

            console.log(`EPG OK (${url}): +${addedChannels} canales nuevos añadidos.`);
        } catch (error) {
            console.error(`ERROR cargando EPG (${url}):`, error.message);
        }
    }

    const totalChannels = Object.keys(epgMap).length;
    console.log(`EPG total combinada: ${totalChannels} canales y ${totalProgrammes} programas.`);
    console.log('Ejemplos de IDs en tu EPG:', Object.keys(epgMap).slice(0, 10));

    return epgMap;
}

async function getIPTVData({ jsonUrl, m3uUrl, epgUrl }) {
    const now = Date.now();
    if (cache.channels.length > 0 && (now - cache.lastUpdated) < CACHE_TTL) {
        return cache;
    }

    const channelMap = new Map();
    loadLocalJSON(channelMap);
    await loadRemoteJSON(channelMap, jsonUrl);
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
    if (!tvgId) return null;
    const key = tvgId.trim().toLowerCase();
    const programs = epgMap[key];
    if (!programs || programs.length === 0) return null;

    const now = new Date();

    for (let i = 0; i < programs.length; i++) {
        const p = programs[i];
        if (p.start && p.stop && now >= p.start && now <= p.stop) {
            const nextProg = programs[i + 1];
            return {
                now: p.title,
                desc: p.desc,
                start: p.start,
                stop: p.stop,
                next: nextProg ? nextProg.title : 'No disponible',
                nextStart: nextProg ? nextProg.start : null
            };
        }
    }
    return null;
}

function clearCache() {
    cache = {
        channels: [],
        epg: {},
        lastUpdated: 0
    };
    console.log('Caché de canales y EPG limpiada manualmente.');
}

module.exports = { getIPTVData, getCurrentProgram, clearCache };
