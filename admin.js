function renderAdminHTML(initialChannelsJson) {
    return `<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Gestor de Canales - Stremio IPTV</title>
    <script src="https://cdn.jsdelivr.net/npm/hls.js@1/dist/hls.min.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/mpegts.js@1.7.3/dist/mpegts.js"></script>
    <style>
        :root {
            --bg: #0f1117;
            --card: #1a1d27;
            --border: #2d3244;
            --primary: #7b5bf5;
            --primary-hover: #6544e0;
            --danger: #e5484d;
            --success: #30a46c;
            --text: #eef0f6;
            --muted: #9499ad;
        }
        * { box-sizing: border-box; font-family: system-ui, -apple-system, sans-serif; }
        body { background: var(--bg); color: var(--text); margin: 0; padding: 20px; }
        .container { max-width: 1100px; margin: 0 auto; }
        header {
            display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center;
            gap: 12px; padding-bottom: 20px; border-bottom: 1px solid var(--border); margin-bottom: 24px;
        }
        h1 { margin: 0; font-size: 1.4rem; }
        .actions { display: flex; flex-wrap: wrap; gap: 10px; }
        button {
            cursor: pointer; border: none; border-radius: 6px; padding: 9px 14px;
            font-weight: 600; font-size: 0.9rem; color: white; background: var(--primary);
            transition: background 0.15s, opacity 0.15s;
        }
        button:hover { background: var(--primary-hover); }
        button:disabled { opacity: 0.35; cursor: not-allowed; }
        button.secondary { background: #2a2f40; }
        button.secondary:hover { background: #373e54; }
        button.success { background: var(--success); }
        button.danger { background: var(--danger); padding: 6px 10px; font-size: 0.8rem; }
        .grid { display: grid; grid-template-columns: 380px 1fr; gap: 24px; align-items: start; }
        @media (max-width: 850px) { .grid { grid-template-columns: 1fr; } }
        .panel {
            background: var(--card); border: 1px solid var(--border);
            border-radius: 10px; padding: 18px;
        }
        .form-group { margin-bottom: 14px; }
        label { display: block; font-size: 0.85rem; color: var(--muted); margin-bottom: 5px; }
        input {
            width: 100%; padding: 9px 11px; border-radius: 6px; border: 1px solid var(--border);
            background: #12141c; color: var(--text); font-size: 0.9rem;
        }
        input:focus { outline: none; border-color: var(--primary); }
        .logo-preview {
            width: 100%; height: 130px; background: #141414; border: 1px dashed var(--border);
            border-radius: 6px; display: flex; align-items: center; justify-content: center;
            margin-top: 8px; padding: 14px; overflow: hidden;
        }
        .logo-preview img {
            width: 100%; height: 100%;
            max-width: 100%; max-height: 100%;
            object-fit: contain;
            display: block;
        }
        .stream-row {
            display: grid; grid-template-columns: 1fr 1.3fr auto; gap: 6px; margin-bottom: 8px;
        }
        .channel-card {
            background: #141720; border: 1px solid var(--border); border-radius: 8px;
            padding: 14px; margin-bottom: 12px; display: flex; gap: 14px; align-items: center;
        }
        .channel-thumb {
            width: 120px; height: 68px; background: #141414; border: 1px solid var(--border);
            border-radius: 6px; display: flex; align-items: center; justify-content: center;
            flex-shrink: 0; padding: 10px; overflow: hidden;
        }
        .channel-thumb img {
            width: 100%; height: 100%;
            max-width: 100%; max-height: 100%;
            object-fit: contain;
            display: block;
        }
        .channel-info { flex: 1; min-width: 0; }
        .channel-title { font-weight: 700; font-size: 1rem; margin-bottom: 4px; }
        .badge {
            display: inline-block; font-size: 0.75rem; background: #262b3d;
            color: #b4bcd0; padding: 2px 8px; border-radius: 99px; margin-right: 6px;
        }
        .stream-list-mini { margin-top: 8px; font-size: 0.8rem; color: var(--muted); }
        .stream-item {
            display: flex; align-items: center; justify-content: space-between;
            gap: 8px; padding: 4px 0; border-bottom: 1px solid #1f2330;
        }
        .stream-item:last-child { border-bottom: none; }
        .stream-url-text {
            flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .stream-tools { display: flex; align-items: center; gap: 5px; flex-shrink: 0; }
        .btn-mini { padding: 3px 8px; font-size: 0.72rem; border-radius: 4px; }
        .status-dot {
            font-size: 0.72rem; padding: 2px 6px; border-radius: 4px;
            background: #262b3d; color: #b4bcd0;
        }
        .status-ok { background: rgba(48, 164, 108, 0.2); color: #5dd898; }
        .status-fail { background: rgba(229, 72, 77, 0.2); color: #ff8b8e; }
        .card-btns { display: flex; flex-direction: column; gap: 6px; }
        .order-btns { display: flex; gap: 4px; }
        .order-btns button { flex: 1; padding: 5px 8px; font-size: 0.78rem; }
        .toast {
            position: fixed; bottom: 20px; right: 20px; background: var(--success);
            color: white; padding: 12px 18px; border-radius: 8px; font-weight: 600;
            display: none; box-shadow: 0 6px 20px rgba(0,0,0,0.4); z-index: 10000;
        }
        .player-modal {
            position: fixed; inset: 0; background: rgba(0, 0, 0, 0.82);
            display: none; align-items: center; justify-content: center;
            z-index: 9999; padding: 20px;
        }
        .player-box {
            width: 100%; max-width: 900px; background: var(--card);
            border: 1px solid var(--border); border-radius: 10px; overflow: hidden;
        }
        .player-header {
            display: flex; justify-content: space-between; align-items: center;
            padding: 12px 16px; border-bottom: 1px solid var(--border);
        }
        .player-body { background: #000; position: relative; }
        .player-body video { width: 100%; max-height: 70vh; display: block; background: #000; }
        .player-info { padding: 10px 16px; font-size: 0.82rem; color: var(--muted); }
    </style>
</head>
<body>
<div class="container">
    <header>
        <div>
            <h1>📺 Gestor de Canales IPTV</h1>
            <small style="color: var(--muted)">Edita tus canales, ordénalos, agrupa IDs de AceStream y descarga tu channels.json</small>
        </div>
        <div class="actions">
            <button type="button" class="secondary" onclick="importFile()">📂 Importar JSON</button>
            <input type="file" id="fileInput" accept=".json" style="display:none" onchange="handleFile(event)">
            <button type="button" class="secondary" onclick="copyJSON()">📋 Copiar JSON</button>
            <button type="button" class="success" onclick="downloadJSON()">⬇️ Descargar Channels JSON</button>
            <button type="button" class="secondary" onclick="copyM3U()">📋 Copiar M3U</button>
            <button type="button" class="success" onclick="downloadM3U()">⬇️ Descargar M3U</button>
            <button type="button" class="secondary" onclick="refreshServerCache()">🔄 Refrescar Caché</button>
        </div>
    </header>

    <div class="grid">
        <div class="panel">
            <h2 id="formTitle" style="margin-top:0; font-size:1.1rem;">➕ Añadir / Editar Canal</h2>
            <input type="hidden" id="editIndex" value="-1">

            <div class="form-group">
                <label>Nombre del canal *</label>
                <input type="text" id="chName" placeholder="Ej: La 1 FHD">
            </div>

            <div class="form-group">
                <label>ID de la guía EPG (tvgId)</label>
                <input type="text" id="chTvgId" placeholder="Ej: La1.es">
            </div>

            <div class="form-group">
                <label>Categoría (genre)</label>
                <input type="text" id="chGenre" placeholder="Ej: Nacionales, Deportes, Cine">
            </div>

            <div class="form-group">
                <label>URL del Logo (PNG / SVG)</label>
                <input type="text" id="chPoster" placeholder="https://..." oninput="updatePreview()">
                <div class="logo-preview">
                    <img id="logoPreviewImg" src="" alt="Vista previa" style="display:none">
                    <span id="logoPlaceholder" style="color:var(--muted); font-size:0.8rem">Vista previa del logo</span>
                </div>
            </div>

            <div class="form-group">
                <label>Enlaces / IDs de AceStream *</label>
                <div id="streamsContainer"></div>
                <button type="button" class="secondary" style="width:100%; margin-top:4px;" onclick="addStreamRow()">+ Añadir otro enlace o ID</button>
            </div>

            <div style="display:flex; gap:8px; margin-top:16px;">
                <button type="button" style="flex:1" onclick="saveChannel()">💾 Guardar Canal</button>
                <button type="button" class="secondary" onclick="resetForm()">Cancelar</button>
            </div>
        </div>

        <div class="panel">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px;">
                <h2 style="margin:0; font-size:1.1rem;">Canales configurados (<span id="count">0</span>)</h2>
                <input type="text" id="searchBox" placeholder="Filtrar canales..." style="width:200px;" oninput="renderList()">
            </div>
            <div id="channelsList"></div>
        </div>
    </div>
</div>

<div id="playerModal" class="player-modal" onclick="if(event.target === this) closePlayer();">
    <div class="player-box">
        <div class="player-header">
            <strong id="playerTitle">Vista previa del canal</strong>
            <button type="button" class="danger btn-mini" onclick="closePlayer()">✕ Cerrar</button>
        </div>
        <div class="player-body">
            <video id="previewVideo" controls autoplay playsinline></video>
        </div>
        <div id="playerStatus" class="player-info">Preparando reproducción...</div>
    </div>
</div>

<div id="toast" class="toast"></div>

<script>
    var channels = ${initialChannelsJson};
    var ACESTREAM_BASE = 'https://mitv-nuvio.duckdns.org/ace/getstream?id=';
    var activeHls = null;
    var activeMpegts = null;

    function showToast(msg) {
        var t = document.getElementById('toast');
        t.textContent = msg;
        t.style.display = 'block';
        setTimeout(function() { t.style.display = 'none'; }, 3000);
    }

    function updatePreview() {
        var url = document.getElementById('chPoster').value.trim();
        var img = document.getElementById('logoPreviewImg');
        var ph = document.getElementById('logoPlaceholder');
        if (url) {
            img.src = url;
            img.style.display = 'block';
            ph.style.display = 'none';
        } else {
            img.style.display = 'none';
            ph.style.display = 'block';
        }
    }

    function addStreamRow(label, url) {
        label = label || '';
        url = url || '';
        var container = document.getElementById('streamsContainer');
        var row = document.createElement('div');
        row.className = 'stream-row';
        row.innerHTML =
            '<input type="text" class="st-label" placeholder="Etiqueta (ej: 1080p)" value="' + label.replace(/"/g, '&quot;') + '">' +
            '<input type="text" class="st-url" placeholder="Hash AceStream o URL" value="' + url.replace(/"/g, '&quot;') + '">' +
            '<button type="button" class="danger" onclick="this.parentElement.remove()">✕</button>';
        container.appendChild(row);
    }

    function resetForm() {
        document.getElementById('editIndex').value = '-1';
        document.getElementById('formTitle').textContent = '➕ Añadir / Editar Canal';
        document.getElementById('chName').value = '';
        document.getElementById('chTvgId').value = '';
        document.getElementById('chGenre').value = '';
        document.getElementById('chPoster').value = '';
        document.getElementById('streamsContainer').innerHTML = '';
        addStreamRow('FHD 1080p', '');
        updatePreview();
    }

    function saveChannel() {
        var name = document.getElementById('chName').value.trim();
        var tvgId = document.getElementById('chTvgId').value.trim();
        var genre = document.getElementById('chGenre').value.trim() || 'General';
        var poster = document.getElementById('chPoster').value.trim();
        var editIndex = parseInt(document.getElementById('editIndex').value, 10);

        if (!name) {
            alert('El nombre del canal es obligatorio.');
            return;
        }

        var rows = document.querySelectorAll('#streamsContainer .stream-row');
        var streams = [];

        rows.forEach(function(r, idx) {
            var label = r.querySelector('.st-label').value.trim() || ('Opción ' + (idx + 1));
            var url = r.querySelector('.st-url').value.trim();

            if (url) {
                if (/^[a-f0-9]{40}$/i.test(url)) {
                    url = ACESTREAM_BASE + url;
                } else if (url.toLowerCase().indexOf('acestream://') === 0) {
                    var id = url.substring(12).trim();
                    url = ACESTREAM_BASE + id;
                }
                streams.push({ label: label, url: url });
            }
        });

        if (streams.length === 0) {
            alert('Añade al menos un enlace o ID de AceStream.');
            return;
        }

        var channelObj = { name: name, tvgId: tvgId, poster: poster, genre: genre, streams: streams };

        if (editIndex >= 0) {
            channels[editIndex] = channelObj;
            showToast('Canal actualizado');
        } else {
            channels.push(channelObj);
            showToast('Canal añadido');
        }

        resetForm();
        renderList();
    }

    function editChannel(index) {
        var ch = channels[index];
        document.getElementById('editIndex').value = index;
        document.getElementById('formTitle').textContent = '✏️ Editando: ' + ch.name;
        document.getElementById('chName').value = ch.name || '';
        document.getElementById('chTvgId').value = ch.tvgId || '';
        document.getElementById('chGenre').value = ch.genre || '';
        document.getElementById('chPoster').value = ch.poster || '';
        updatePreview();

        var container = document.getElementById('streamsContainer');
        container.innerHTML = '';
        (ch.streams || []).forEach(function(s) { addStreamRow(s.label, s.url); });
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function deleteChannel(index) {
        if (!confirm('¿Eliminar este canal?')) return;
        channels.splice(index, 1);
        renderList();
        showToast('Canal eliminado');
    }

    function moveChannel(index, direction) {
        var newIndex = index + direction;
        if (newIndex < 0 || newIndex >= channels.length) return;
        var temp = channels[index];
        channels[index] = channels[newIndex];
        channels[newIndex] = temp;
        renderList();
    }

    function renderList() {
        var listEl = document.getElementById('channelsList');
        var query = document.getElementById('searchBox').value.toLowerCase();
        var isFiltering = query.length > 0;
        document.getElementById('count').textContent = channels.length;
        listEl.innerHTML = '';

        channels.forEach(function(ch, index) {
            if (isFiltering && ch.name.toLowerCase().indexOf(query) === -1 && (ch.genre || '').toLowerCase().indexOf(query) === -1) {
                return;
            }
            var streamsHtml = (ch.streams || []).map(function(s, sIdx) {
                var safeId = 'st_' + index + '_' + sIdx;
                return '<div class="stream-item">' +
                    '<div class="stream-url-text">• <b>' + s.label + ':</b> ' + s.url + '</div>' +
                    '<div class="stream-tools">' +
                        '<span id="' + safeId + '" class="status-dot">Sin probar</span>' +
                        '<button type="button" class="secondary btn-mini" onclick="checkStreamByIdx(' + index + ', ' + sIdx + ')">Probar</button>' +
                        '<button type="button" class="btn-mini" onclick="openPlayerByIdx(' + index + ', ' + sIdx + ')">▶ Ver</button>' +
                    '</div>' +
                '</div>';
            }).join('');

            var card = document.createElement('div');
            card.className = 'channel-card';
            card.innerHTML =
                '<div class="channel-thumb">' +
                    '<img src="' + (ch.poster || 'https://via.placeholder.com/160x90/141414/FFFFFF?text=TV') + '" alt="">' +
                '</div>' +
                '<div class="channel-info">' +
                    '<div class="channel-title">' + ch.name + '</div>' +
                    '<div>' +
                        '<span class="badge">' + (ch.genre || 'General') + '</span>' +
                        (ch.tvgId ? '<span class="badge">EPG: ' + ch.tvgId + '</span>' : '') +
                        '<span class="badge">' + ch.streams.length + ' enlaces</span>' +
                    '</div>' +
                    '<div class="stream-list-mini">' + streamsHtml + '</div>' +
                '</div>' +
                '<div class="card-btns">' +
                    '<div class="order-btns">' +
                        '<button type="button" class="secondary" title="Subir canal" onclick="moveChannel(' + index + ', -1)"' + (index === 0 || isFiltering ? ' disabled' : '') + '>▲</button>' +
                        '<button type="button" class="secondary" title="Bajar canal" onclick="moveChannel(' + index + ', 1)"' + (index === channels.length - 1 || isFiltering ? ' disabled' : '') + '>▼</button>' +
                    '</div>' +
                    '<button type="button" class="secondary" onclick="editChannel(' + index + ')">Editar</button>' +
                    '<button type="button" class="danger" onclick="deleteChannel(' + index + ')">Borrar</button>' +
                '</div>';
            listEl.appendChild(card);
        });
    }

    function checkStreamByIdx(chIndex, stIndex) {
        var ch = channels[chIndex];
        if (!ch || !ch.streams || !ch.streams[stIndex]) return;
        var url = ch.streams[stIndex].url;
        var badge = document.getElementById('st_' + chIndex + '_' + stIndex);
        if (!badge) return;

        badge.className = 'status-dot';
        badge.textContent = 'Probando...';

        fetch('/admin/check-stream?url=' + encodeURIComponent(url))
            .then(function(res) { return res.json(); })
            .then(function(data) {
                if (data.online) {
                    badge.className = 'status-dot status-ok';
                    badge.textContent = '● Online';
                } else {
                    badge.className = 'status-dot status-fail';
                    badge.textContent = '● Caído';
                    badge.title = data.error || ('HTTP ' + data.status);
                }
            })
            .catch(function() {
                badge.className = 'status-dot status-fail';
                badge.textContent = '● Error';
            });
    }

    function destroyPlayers() {
        var video = document.getElementById('previewVideo');
        if (activeHls) {
            activeHls.destroy();
            activeHls = null;
        }
        if (activeMpegts) {
            activeMpegts.pause();
            activeMpegts.unload();
            activeMpegts.detachMediaElement();
            activeMpegts.destroy();
            activeMpegts = null;
        }
        video.removeAttribute('src');
        video.load();
    }

    function openPlayerByIdx(chIndex, stIndex) {
        var ch = channels[chIndex];
        if (!ch || !ch.streams || !ch.streams[stIndex]) return;
        var s = ch.streams[stIndex];
        var url = s.url;
        var title = ch.name + ' - ' + s.label;

        var modal = document.getElementById('playerModal');
        var titleEl = document.getElementById('playerTitle');
        var statusEl = document.getElementById('playerStatus');
        var video = document.getElementById('previewVideo');

        destroyPlayers();
        titleEl.textContent = title;
        statusEl.textContent = 'Conectando con: ' + url;
        modal.style.display = 'flex';

        var isHls = url.toLowerCase().indexOf('.m3u8') !== -1;

        if (isHls && window.Hls && Hls.isSupported()) {
            activeHls = new Hls();
            activeHls.loadSource(url);
            activeHls.attachMedia(video);
            activeHls.on(Hls.Events.MANIFEST_PARSED, function() {
                statusEl.textContent = 'Reproduciendo stream HLS';
                video.play().catch(function() {});
            });
            activeHls.on(Hls.Events.ERROR, function(event, data) {
                if (data.fatal) {
                    statusEl.textContent = 'Error HLS: ' + data.details;
                }
            });
        } else if (!isHls && window.mpegts && mpegts.isSupported()) {
            activeMpegts = mpegts.createPlayer({
                type: 'mpegts',
                isLive: true,
                url: url
            });
            activeMpegts.attachMediaElement(video);
            activeMpegts.load();
            activeMpegts.on(mpegts.Events.ERROR, function(errType, errDetail) {
                statusEl.textContent = 'Error de reproducción (' + errType + '): ' + errDetail;
            });
            statusEl.textContent = 'Cargando stream MPEG-TS / AceStream...';
            video.play().catch(function() {});
        } else {
            video.src = url;
            video.play().catch(function() {
                statusEl.textContent = 'El navegador no pudo reproducir este formato directamente.';
            });
        }
    }

    function closePlayer() {
        destroyPlayers();
        document.getElementById('playerModal').style.display = 'none';
    }

    function getCleanExport() {
        return JSON.stringify(channels.map(function(c) {
            return {
                name: c.name,
                tvgId: c.tvgId || '',
                poster: c.poster || '',
                genre: c.genre || 'General',
                streams: c.streams
            };
        }), null, 2);
    }

    function downloadJSON() {
        var blob = new Blob([getCleanExport()], { type: 'application/json' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'channels.json';
        a.click();
        URL.revokeObjectURL(url);
        showToast('Archivo channels.json descargado');
    }

    function copyJSON() {
        var text = getCleanExport();
        if (navigator.clipboard && window.isSecureContext) {
            navigator.clipboard.writeText(text).then(function() {
                showToast('JSON copiado al portapapeles');
            }).catch(function() {
                fallbackCopy(text);
            });
        } else {
            fallbackCopy(text);
        }
    }

    function copyM3U() {
        fetch('/playlist.m3u')
            .then(function(res) {
                if (!res.ok) throw new Error('Error generando M3U');
                return res.text();
            })
            .then(function(text) {
                if (navigator.clipboard && window.isSecureContext) {
                    navigator.clipboard.writeText(text).then(function() {
                        showToast('M3U copiado al portapapeles');
                    }).catch(function() {
                        fallbackCopy(text);
                    });
                } else {
                    fallbackCopy(text);
                }
            })
            .catch(function(err) {
                console.error(err);
                showToast('Error al copiar la lista M3U');
            });
    }

    function downloadM3U() {
        fetch('/playlist.m3u')
            .then(function(res) {
                if (!res.ok) throw new Error('Error generando M3U');
                return res.text();
            })
            .then(function(text) {
                var blob = new Blob([text], { type: 'audio/x-mpegurl;charset=utf-8' });
                var url = URL.createObjectURL(blob);
                var a = document.createElement('a');
                a.href = url;
                a.download = 'playlist.m3u';
                a.click();
                URL.revokeObjectURL(url);
                showToast('Archivo playlist.m3u descargado');
            })
            .catch(function(err) {
                console.error(err);
                showToast('Error al descargar playlist.m3u');
            });
    }

    function fallbackCopy(text) {
        var textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.top = '-9999px';
        textarea.style.left = '-9999px';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        try {
            var ok = document.execCommand('copy');
            if (ok) {
                showToast('JSON copiado al portapapeles');
            } else {
                alert('No se pudo copiar automáticamente. Usa el botón Descargar.');
            }
        } catch (err) {
            alert('No se pudo copiar automáticamente. Usa el botón Descargar.');
        }
        document.body.removeChild(textarea);
    }

    function importFile() {
        document.getElementById('fileInput').click();
    }

    function handleFile(event) {
        var file = event.target.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function(e) {
            try {
                var parsed = JSON.parse(e.target.result);
                if (Array.isArray(parsed)) {
                    channels = parsed;
                    renderList();
                    showToast('Lista importada correctamente');
                }
            } catch (err) {
                alert('El archivo no es un JSON válido.');
            }
        };
        reader.readAsText(file);
    }

    function refreshServerCache() {
        fetch('/refresh').then(function(res) {
            if (res.ok) showToast('Caché del servidor actualizada');
        });
    }

    resetForm();
    renderList();
</script>
</body>
</html>`;
}

module.exports = { renderAdminHTML };
