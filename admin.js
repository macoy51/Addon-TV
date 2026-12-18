function renderAdminHTML(initialChannelsJson) {
    return `<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Gestor de Canales - Stremio IPTV</title>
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
            transition: background 0.15s;
        }
        button:hover { background: var(--primary-hover); }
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
        .stream-list-mini { margin-top: 8px; font-size: 0.8rem; color: var(--muted); }
        .stream-list-mini div { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .card-btns { display: flex; flex-direction: column; gap: 6px; }
        .toast {
            position: fixed; bottom: 20px; right: 20px; background: var(--success);
            color: white; padding: 12px 18px; border-radius: 8px; font-weight: 600;
            display: none; box-shadow: 0 6px 20px rgba(0,0,0,0.4);
        }
    </style>
</head>
<body>
<div class="container">
    <header>
        <div>
            <h1>📺 Gestor de Canales IPTV</h1>
            <small style="color: var(--muted)">Edita tus canales, agrupa IDs de AceStream y descarga tu channels.json</small>
        </div>
        <div class="actions">
            <button class="secondary" onclick="importFile()">📂 Importar JSON</button>
            <input type="file" id="fileInput" accept=".json" style="display:none" onchange="handleFile(event)">
            <button class="secondary" onclick="copyJSON()">📋 Copiar JSON</button>
            <button class="success" onclick="downloadJSON()">⬇️ Descargar channels.json</button>
            <button class="secondary" onclick="refreshServerCache()">🔄 Refrescar Caché</button>
        </div>
    </header>

    <div class="grid">
        <!-- FORMULARIO -->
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
                <button style="flex:1" onclick="saveChannel()">💾 Guardar Canal</button>
                <button type="button" class="secondary" onclick="resetForm()">Cancelar</button>
            </div>
        </div>

        <!-- LISTA DE CANALES -->
        <div class="panel">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px;">
                <h2 style="margin:0; font-size:1.1rem;">Canales configurados (<span id="count">0</span>)</h2>
                <input type="text" id="searchBox" placeholder="Filtrar canales..." style="width:200px;" oninput="renderList()">
            </div>
            <div id="channelsList"></div>
        </div>
    </div>
</div>

<div id="toast" class="toast"></div>

<script>
    let channels = ${initialChannelsJson};

    function showToast(msg) {
        const t = document.getElementById('toast');
        t.textContent = msg;
        t.style.display = 'block';
        setTimeout(() => { t.style.display = 'none'; }, 3000);
    }

    function updatePreview() {
        const url = document.getElementById('chPoster').value.trim();
        const img = document.getElementById('logoPreviewImg');
        const ph = document.getElementById('logoPlaceholder');
        if (url) {
            img.src = url;
            img.style.display = 'block';
            ph.style.display = 'none';
        } else {
            img.style.display = 'none';
            ph.style.display = 'block';
        }
    }

    function addStreamRow(label = '', url = '') {
        const container = document.getElementById('streamsContainer');
        const row = document.createElement('div');
        row.className = 'stream-row';
        row.innerHTML = \`
            <input type="text" class="st-label" placeholder="Etiqueta (ej: 1080p)" value="\${label.replace(/"/g, '&quot;')}">
            <input type="text" class="st-url" placeholder="Hash AceStream o URL" value="\${url.replace(/"/g, '&quot;')}">
            <button type="button" class="danger" onclick="this.parentElement.remove()">✕</button>
        \`;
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
        const name = document.getElementById('chName').value.trim();
        const tvgId = document.getElementById('chTvgId').value.trim();
        const genre = document.getElementById('chGenre').value.trim() || 'General';
        const poster = document.getElementById('chPoster').value.trim();
        const editIndex = parseInt(document.getElementById('editIndex').value, 10);

        if (!name) {
            alert('El nombre del canal es obligatorio.');
            return;
        }

        const rows = document.querySelectorAll('#streamsContainer .stream-row');
        const ACESTREAM_BASE = 'http://51.170.49.175:6878/ace/getstream?id=';

        rows.forEach((r, idx) => {
            const label = r.querySelector('.st-label').value.trim() || `Opción ${idx + 1}`;
            let url = r.querySelector('.st-url').value.trim();

            if (url) {
                // Si pegas únicamente el hash de 40 caracteres (ej. 123456...abcdef)
                if (/^[a-f0-9]{40}$/i.test(url)) {
                    url = ACESTREAM_BASE + url;
                }
                // Si pegas el enlace con prefijo acestream://
                else if (url.toLowerCase().startsWith('acestream://')) {
                    const id = url.replace(/^acestream:\/\//i, '').trim();
                    url = ACESTREAM_BASE + id;
                }
                streams.push({ label, url });
            }
        });

        if (streams.length === 0) {
            alert('Añade al menos un enlace o ID de AceStream.');
            return;
        }

        const channelObj = { name, tvgId, poster, genre, streams };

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
        const ch = channels[index];
        document.getElementById('editIndex').value = index;
        document.getElementById('formTitle').textContent = '✏️ Editando: ' + ch.name;
        document.getElementById('chName').value = ch.name || '';
        document.getElementById('chTvgId').value = ch.tvgId || '';
        document.getElementById('chGenre').value = ch.genre || '';
        document.getElementById('chPoster').value = ch.poster || '';
        updatePreview();

        const container = document.getElementById('streamsContainer');
        container.innerHTML = '';
        (ch.streams || []).forEach(s => addStreamRow(s.label, s.url));
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function deleteChannel(index) {
        if (!confirm('¿Eliminar este canal?')) return;
        channels.splice(index, 1);
        renderList();
        showToast('Canal eliminado');
    }

    function renderList() {
        const listEl = document.getElementById('channelsList');
        const query = document.getElementById('searchBox').value.toLowerCase();
        document.getElementById('count').textContent = channels.length;
        listEl.innerHTML = '';

        channels.forEach((ch, index) => {
            if (query && !ch.name.toLowerCase().includes(query) && !(ch.genre || '').toLowerCase().includes(query)) {
                return;
            }
            const streamsHtml = (ch.streams || []).map(s => \`<div>• <b>\${s.label}:</b> \${s.url}</div>\`).join('');
            const card = document.createElement('div');
            card.className = 'channel-card';
            card.innerHTML = \`
                <div class="channel-thumb">
                    <img src="\${ch.poster || 'https://via.placeholder.com/160x90/141414/FFFFFF?text=TV'}" alt="">
                </div>
                <div class="channel-info">
                    <div class="channel-title">\${ch.name}</div>
                    <div>
                        <span class="badge">\${ch.genre || 'General'}</span>
                        \${ch.tvgId ? \`<span class="badge">EPG: \${ch.tvgId}</span>\` : ''}
                        <span class="badge">\${ch.streams.length} enlaces</span>
                    </div>
                    <div class="stream-list-mini">\${streamsHtml}</div>
                </div>
                <div class="card-btns">
                    <button class="secondary" onclick="editChannel(\${index})">Editar</button>
                    <button class="danger" onclick="deleteChannel(\${index})">Borrar</button>
                </div>
            \`;
            listEl.appendChild(card);
        });
    }

    function getCleanExport() {
        return JSON.stringify(channels.map(c => ({
            name: c.name,
            tvgId: c.tvgId || '',
            poster: c.poster || '',
            genre: c.genre || 'General',
            streams: c.streams
        })), null, 2);
    }

    function downloadJSON() {
        const blob = new Blob([getCleanExport()], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'channels.json';
        a.click();
        URL.revokeObjectURL(url);
        showToast('Archivo channels.json descargado');
    }

    function copyJSON() {
        navigator.clipboard.writeText(getCleanExport());
        showToast('JSON copiado al portapapeles');
    }

    function importFile() {
        document.getElementById('fileInput').click();
    }

    function handleFile(event) {
        const file = event.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = function(e) {
            try {
                const parsed = JSON.parse(e.target.result);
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

    async function refreshServerCache() {
        const res = await fetch('/refresh');
        if (res.ok) showToast('Caché del servidor actualizada');
    }

    // Inicializar
    resetForm();
    renderList();
</script>
</body>
</html>`;
}

module.exports = { renderAdminHTML };
