const { app, BrowserWindow, Menu, ipcMain, safeStorage, shell } = require('electron');
const path = require('path'), fs = require('fs'), AdmZip = require('adm-zip');
const { Client, Authenticator } = require('minecraft-launcher-core');
const { Auth } = require('msmc');
let win, auth = null, ms = false;
const U = app.getPath('userData'), root = path.join(U, 'minecraft'), tf = path.join(U, 'session.bin');
const inst = n => path.join(root, 'instances', String(n).replace(/[^\w-]+/g, '_'));
const send = (c, d) => { if (win && !win.isDestroyed()) win.webContents.send(c, d); };
const J = (u, o = {}) => fetch(u, { ...o, headers: { 'User-Agent': 'FTlauncher/1.2', ...(o.headers || {}) } }).then(r => { if (!r.ok) throw new Error(u.split('?')[0] + ' returned ' + r.status); return r.json(); });
const bearer = () => ({ Authorization: 'Bearer ' + auth.access_token });

/* ---- account (saved, encrypted) ---- */
async function useMs(x) {
  const t = await x.getMinecraft(); auth = t.mclc(); ms = true;
  const s = x.save(), tok = typeof s === 'string' ? s : (s.refresh_token || JSON.stringify(s));
  try { if (safeStorage.isEncryptionAvailable()) fs.writeFileSync(tf, safeStorage.encryptString(tok)); } catch (e) {}
  return t.profile.name;
}
async function restore() {
  try { return await useMs(await new Auth('select_account').refresh(safeStorage.decryptString(fs.readFileSync(tf)))); } catch (e) { return null; }
}
ipcMain.handle('login', async () => { try { return { ok: true, name: await useMs(await new Auth('select_account').launch('electron')) }; } catch (e) { return { ok: false, err: 'Sign-in failed: ' + String((e && e.message) || e) }; } });
ipcMain.handle('session', restore);
ipcMain.handle('logout', () => { auth = null; ms = false; try { fs.unlinkSync(tf); } catch (e) {} return true; });
ipcMain.handle('offline', (e, n) => { auth = Authenticator.getAuth(n); ms = false; return true; });

/* ---- versions, Java, Fabric ---- */
ipcMain.handle('versions', async () => { try {
  const j = await J('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json');
  return [...j.versions.filter(v => v.type === 'release').slice(0, 40), ...j.versions.filter(v => v.type === 'snapshot').slice(0, 2)].map(v => ({ id: v.id, type: v.type }));
} catch (e) { return []; } });
const need = v => { const m = /^1\.(\d+)(?:\.(\d+))?/.exec(v); if (!m) return 21; const a = +m[1], b = +(m[2] || 0); return a >= 21 || (a === 20 && b >= 5) ? 21 : a >= 17 ? 17 : 8; };
const find = d => { if (!fs.existsSync(d)) return null; for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) { const r = find(p); if (r) return r; } else if (f.name === 'javaw.exe') return p; } return null; };
async function ensureJava(major, custom) {
  if (custom) return custom;
  const d = path.join(U, 'java', String(major)); let j = find(d); if (j) return j;
  send('log', 'Downloading Java ' + major + '…');
  const r = await fetch(`https://api.adoptium.net/v3/binary/latest/${major}/ga/windows/x64/jre/hotspot/normal/eclipse`);
  if (!r.ok) throw new Error('Could not download Java ' + major + '. Check your connection or set a Java path in Settings.');
  new AdmZip(Buffer.from(await r.arrayBuffer())).extractAllTo(d, true);
  j = find(d); if (!j) throw new Error('Java install failed.'); return j;
}
async function fabric(mc) {
  const ls = await J('https://meta.fabricmc.net/v2/versions/loader/' + mc);
  if (!ls.length) throw new Error('Fabric does not support ' + mc + ' yet.');
  const l = (ls.find(x => x.loader.stable) || ls[0]).loader.version, id = `fabric-loader-${l}-${mc}`, f = path.join(root, 'versions', id, id + '.json');
  if (!fs.existsSync(f)) { const p = await J(`https://meta.fabricmc.net/v2/versions/loader/${mc}/${l}/profile/json`); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(p)); }
  return id;
}

/* ---- FTlauncher branding pack ---- */
function packFmt(v) {
  const m = /^1\.(\d+)(?:\.(\d+))?/.exec(v); if (!m) return 75;
  const n = +m[1] * 100 + +(m[2] || 0);
  const T = [[2111, 75], [2109, 69], [2107, 64], [2106, 63], [2105, 55], [2104, 46], [2102, 42], [2100, 34], [2005, 32], [2003, 22], [2002, 18], [2000, 15], [1904, 13], [1903, 12], [1900, 9], [1800, 8], [1700, 7], [1602, 6], [1500, 5], [1300, 4], [900, 3], [0, 1]];
  return T.find(x => n >= x[0])[1];
}
function writePack(gd, mc, brand) {
  brand = String(brand || 'MADE by filthy').replace(/[\r\n"\\]/g, '').slice(0, 60) || 'MADE by filthy';
  const fmt = packFmt(mc), pack = { pack_format: fmt, description: '\u00a7dFTlauncher \u00a77- ' + brand };
  if (fmt >= 18 && fmt < 69) pack.supported_formats = { min_inclusive: 1, max_inclusive: 999 };
  if (fmt >= 69) { pack.min_format = 1; pack.max_format = 999; }
  const z = new AdmZip(), add = (n, b) => z.addFile(n, Buffer.isBuffer(b) ? b : Buffer.from(b));
  add('pack.mcmeta', JSON.stringify({ pack }));
  add('assets/minecraft/texts/splashes.txt', [brand + '!', brand + '!', brand, brand + '!!!'].join('\n') + '\n');
  add('assets/minecraft/lang/en_us.json', JSON.stringify({ 'title.credits': brand }));
  add('assets/minecraft/lang/en_gb.json', JSON.stringify({ 'title.credits': brand }));
  for (let i = 0; i < 6; i++) add(`assets/minecraft/textures/gui/title/background/panorama_${i}.png`, fs.readFileSync(path.join(__dirname, 'assets', `panorama_${i}.png`)));
  add('pack.png', fs.readFileSync(path.join(__dirname, 'assets', 'pack.png')));
  fs.mkdirSync(path.join(gd, 'resourcepacks'), { recursive: true });
  z.writeZip(path.join(gd, 'resourcepacks', 'FTlauncher.zip'));
  const f = path.join(gd, 'options.txt'), id = 'file/FTlauncher.zip'; let t = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
  const m = /^resourcePacks:(.*)$/m.exec(t);
  if (m) { let a; try { a = JSON.parse(m[1]); } catch (e) { a = ['vanilla']; } if (!a.includes(id)) { a.push(id); t = t.replace(/^resourcePacks:.*$/m, 'resourcePacks:' + JSON.stringify(a)); } }
  else t += (t && !t.endsWith('\n') ? '\n' : '') + 'resourcePacks:["vanilla","' + id + '"]\n';
  fs.writeFileSync(f, t);
}

/* ---- launch ---- */
ipcMain.handle('launch', async (e, o) => {
  if (!auth) return { ok: false, err: 'Sign in first (bottom left).' };
  try {
    if (ms) await restore();
    const java = await ensureJava(need(o.number), o.java);
    const version = { number: o.number, type: o.type };
    if (o.loader === 'fabric') { send('log', 'Preparing Fabric…'); version.custom = await fabric(o.number); }
    const gd = inst(o.name); fs.mkdirSync(gd, { recursive: true });
    if (o.pack !== false) { try { writePack(gd, o.number, o.brand); } catch (e) { send('log', 'Branding pack skipped: ' + e.message); } }
    const l = new Client();
    l.on('progress', p => send('prog', p)); l.on('data', d => send('log', String(d))); l.on('debug', d => send('log', String(d)));
    l.on('close', c => { if (!o.keep && win) win.show(); send('closed', c); });
    const p = await l.launch({ authorization: auth, root, javaPath: java, version, memory: { max: o.ram + 'G', min: '1G' }, overrides: { gameDirectory: gd }, window: o.fs ? { fullscreen: true } : undefined });
    if (!p) return { ok: false, err: 'Minecraft could not start.' };
    if (!o.keep && win) win.hide();
    return { ok: true };
  } catch (err) { return { ok: false, err: String((err && err.message) || err) }; }
});

/* ---- mods (Modrinth) ---- */
const MR = 'https://api.modrinth.com/v2';
ipcMain.handle('mr-search', async (e, q, mc) => { try {
  const f = encodeURIComponent(JSON.stringify([['project_type:mod'], ['categories:fabric'], ['versions:' + mc]]));
  return (await J(`${MR}/search?query=${encodeURIComponent(q)}&limit=20&facets=${f}`)).hits.map(h => ({ id: h.project_id, title: h.title, desc: h.description, icon: h.icon_url }));
} catch (x) { return []; } });
async function getMod(id, mc, dir, seen) {
  if (seen.has(id)) return; seen.add(id);
  const vs = await J(`${MR}/project/${id}/version?game_versions=${encodeURIComponent(JSON.stringify([mc]))}&loaders=${encodeURIComponent('["fabric"]')}`);
  if (!vs.length) throw new Error('No Fabric build for ' + mc);
  const v = vs[0], f = v.files.find(x => x.primary) || v.files[0];
  for (const d of v.dependencies || []) if (d.dependency_type === 'required' && d.project_id) await getMod(d.project_id, mc, dir, seen);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, path.basename(f.filename)), Buffer.from(await (await fetch(f.url)).arrayBuffer()));
}
ipcMain.handle('mr-install', async (e, o) => { try { await getMod(o.id, o.mc, path.join(inst(o.name), 'mods'), new Set()); return { ok: true }; } catch (x) { return { ok: false, err: x.message }; } });
const BUNDLE = ['fabric-api', 'sodium', 'lithium', 'ferrite-core', 'modmenu', 'zoomify', 'appleskin', 'xaeros-minimap', 'mouse-tweaks'];
ipcMain.handle('mr-bundle', async (e, o) => { const ok = [], fail = [], seen = new Set(); for (const s of BUNDLE) { try { await getMod(s, o.mc, path.join(inst(o.name), 'mods'), seen); ok.push(s); } catch (x) { fail.push(s); } } return { ok, fail }; });
ipcMain.handle('mods-list', (e, n) => { const d = path.join(inst(n), 'mods'); return fs.existsSync(d) ? fs.readdirSync(d).filter(f => /\.jar(\.disabled)?$/.test(f)).map(f => ({ file: f, on: !f.endsWith('.disabled') })) : []; });
ipcMain.handle('mod-toggle', (e, n, f) => { f = path.basename(f); const d = path.join(inst(n), 'mods'); fs.renameSync(path.join(d, f), path.join(d, f.endsWith('.disabled') ? f.replace(/\.disabled$/, '') : f + '.disabled')); return true; });
ipcMain.handle('mod-remove', (e, n, f) => { fs.unlinkSync(path.join(inst(n), 'mods', path.basename(f))); return true; });

/* ---- skins ---- */
ipcMain.handle('skin-get', async () => { if (!ms) return null; try {
  const s = (await J('https://api.minecraftservices.com/minecraft/profile', { headers: bearer() })).skins.find(k => k.state === 'ACTIVE'); if (!s) return null;
  const b = Buffer.from(await (await fetch(s.url)).arrayBuffer()); return { png: 'data:image/png;base64,' + b.toString('base64'), variant: s.variant.toLowerCase() };
} catch (e) { return null; } });
ipcMain.handle('skin-set', async (e, o) => {
  if (!ms) return { ok: false, err: 'Sign in with Microsoft to change your skin.' };
  try {
    await restore(); const fd = new FormData(); fd.append('variant', o.variant);
    fd.append('file', new Blob([Buffer.from(o.png, 'base64')], { type: 'image/png' }), 'skin.png');
    const r = await fetch('https://api.minecraftservices.com/minecraft/profile/skins', { method: 'POST', headers: bearer(), body: fd });
    return r.ok ? { ok: true } : { ok: false, err: 'Skin upload failed (' + r.status + ').' };
  } catch (x) { return { ok: false, err: x.message }; }
});

/* ---- Discord ---- */
ipcMain.handle('open', (e, u) => { if (/^https:\/\/(discord\.gg|discord\.com)\//.test(String(u))) shell.openExternal(u); return true; });
ipcMain.handle('discord-link', async (e, o) => {
  if (!ms) return { ok: false, err: 'Sign in with Microsoft first.' };
  const base = String(o.url || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//.test(base)) return { ok: false, err: 'Set the Bot server URL in Settings first.' };
  try {
    await restore();
    const r = await fetch(base + '/api/link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: String(o.code).trim().toUpperCase(), token: auth.access_token }) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, name: j.name } : { ok: false, err: j.error || 'Bot server returned ' + r.status };
  } catch (x) { return { ok: false, err: 'Could not reach the bot server.' }; }
});

function create() {
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({ width: 1180, height: 760, minWidth: 820, minHeight: 560, title: 'FTlauncher', backgroundColor: '#10131c', autoHideMenuBar: true,
    icon: path.join(__dirname, 'build', 'icon.png'), webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true } });
  win.loadFile(path.join(__dirname, 'index.html'));
  try { if (app.isPackaged) require('electron-updater').autoUpdater.checkForUpdatesAndNotify(); } catch (e) {}
}
app.whenReady().then(create);
app.on('window-all-closed', () => app.quit());
