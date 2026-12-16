// Site TREHZA MENDOZA + bot Telegram d'administration. Aucune dépendance : Node 18+.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');

let cfg = {};
try { cfg = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8')); }
catch (e) { console.error('config.json illisible :', e.message); process.exit(1); }
const TOKEN = process.env.BOT_TOKEN || cfg.token;
const ADMIN = String(process.env.ADMIN_ID || cfg.admin_id || '');
const PORT = process.env.PORT || cfg.port || 3000;
const TG = process.env.TG_API || 'https://api.telegram.org';
const botOn = /^\d+:.+/.test(TOKEN || '');

const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
const UP = path.join(DATA, 'uploads'); fs.mkdirSync(UP, { recursive: true });
const DBF = path.join(DATA, 'db.json');
let db = {
  profile: { name: '𝑻𝑹𝑬𝑯𝒁𝑨 𝑴𝑬𝑵𝑫𝑶𝒁𝑨', photo: 'img/profil.jpg',
    bio: '💻 Développeur & Informaticien\n🤖 Créateur de Bots & Sites Web\n🎓 Formateur | 🛍️ Vendeur\n🎬 Créateur de contenu\n🚀 Entrepreneur digital & Innovateur\n— TREHZA MENDOZA 🖤' },
  posts: [], stories: [], songs: [], messages: [], users: {}, sessions: {},
  backgrounds: [1, 2, 3, 4].map(i => ({ url: `img/fond${i}.jpg` })),
  prefix: '/', private: false, offset: 0
};
if (fs.existsSync(DBF)) db = { ...db, ...JSON.parse(fs.readFileSync(DBF, 'utf8')) };
const save = () => { fs.writeFileSync(DBF + '.tmp', JSON.stringify(db)); fs.renameSync(DBF + '.tmp', DBF); };
const id = () => crypto.randomBytes(9).toString('hex');

const EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/gif': '.gif', 'image/webp': '.webp',
  'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov',
  'audio/mpeg': '.mp3', 'audio/mp4': '.m4a', 'audio/webm': '.weba', 'audio/ogg': '.ogg' };
const MIME = { '.html': 'text/html; charset=utf-8', ...Object.fromEntries(Object.entries(EXT).map(([m, e]) => [e, m])) };
function store(buf, ext) { const n = id() + ext; fs.writeFileSync(path.join(UP, n), buf); return 'uploads/' + n; }

// ---------- Telegram ----------
async function tg(method, params = {}) {
  const r = await fetch(`${TG}/bot${TOKEN}/${method}`, { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify(params), signal: AbortSignal.timeout(45000) });
  const j = await r.json();
  if (!j.ok) throw new Error(j.description || 'Erreur Telegram');
  return j.result;
}
async function download(fileId, ext) {
  const f = await tg('getFile', { file_id: fileId });
  const r = await fetch(`${TG}/file/bot${TOKEN}/${f.file_path}`);
  if (!r.ok) throw new Error('téléchargement impossible');
  return store(Buffer.from(await r.arrayBuffer()), ext || path.extname(f.file_path).toLowerCase() || '.bin');
}
function mediaOf(m) {
  if (m.photo) return { id: m.photo.at(-1).file_id, type: 'image', ext: '.jpg' };
  if (m.animation) return { id: m.animation.file_id, type: 'video', ext: '.mp4', gif: true };
  if (m.video) return { id: m.video.file_id, type: 'video', ext: EXT[m.video.mime_type] || '.mp4' };
  if (m.audio) return { id: m.audio.file_id, type: 'audio', ext: EXT[m.audio.mime_type] || '.mp3' };
  if (m.voice) return { id: m.voice.file_id, type: 'audio', ext: '.ogg' };
  const t = m.document?.mime_type, e = EXT[t];
  if (e) return { id: m.document.file_id, type: t.split('/')[0], ext: e };
  return null;
}

let job = null; // commande en cours
const HELP = p => `Commandes :
${p}menu - cette liste
${p}pbt - publier images/vidéos + description + lien Acheter
${p}prof - changer photo, nom ou description du site
${p}story - ajouter une story (24 h)
${p}pub - message dans la communauté
${p}utilisateur - voir les utilisateurs
${p}apparence - ajouter des images de fond (100 max)
${p}song - ajouter une musique de fond
${p}prefix ! - changer le préfixe
${p}p - communauté privée / publique
${p}liste - voir les publications
${p}suppr ID - supprimer une publication
${p}annuler - annuler la commande en cours`;

async function onMessage(m) {
  const chat = m.chat.id, say = t => tg('sendMessage', { chat_id: chat, text: t });
  const text = (m.text || '').trim();
  if (text === '/id') return say('Votre ID Telegram : ' + m.from.id);
  if (!ADMIN || String(m.from.id) !== ADMIN || m.chat.type !== 'private') {
    if (text.startsWith('/start') && m.chat.type === 'private') return say('Bonjour ! Retournez sur le site pour recevoir votre code.\nVotre ID Telegram : ' + m.from.id);
    return;
  }
  const P = db.prefix;
  if (text.startsWith(P) || text === '/menu' || text === '/start') {
    const raw = text.startsWith(P) ? text.slice(P.length) : text.slice(1);
    const [c, ...rest] = raw.split(/\s+/), arg = rest.join(' ');
    switch (c.toLowerCase()) {
      case 'start': case 'menu': return say(HELP(P));
      case 'annuler': job = null; return say('Annulé.');
      case 'pbt': job = { k: 'pbt', step: 'media', media: [] }; return say(`Envoyez vos photos, vidéos ou GIF (10 max). Quand tout est envoyé : ${P}ok`);
      case 'ok':
        if (job?.k === 'pbt' && job.step === 'media') {
          if (!job.media.length) return say('Envoyez au moins une photo ou vidéo.');
          job.step = 'desc'; return say('Écrivez la description (ou : non)');
        }
        job = null; return say('Terminé.');
      case 'prof': job = { k: 'prof' }; return say('Envoyez :\n- une photo pour changer le profil\n- nom: Nouveau nom\n- bio: Nouvelle description');
      case 'story': job = { k: 'story' }; return say(`Envoyez vos photos ou vidéos de story. Fini : ${P}ok`);
      case 'pub': job = { k: 'pub' }; return say('Envoyez le message (texte, photo, vidéo ou vocal) pour la communauté.');
      case 'apparence': job = { k: 'bg' }; return say(`Envoyez vos images de fond (${db.backgrounds.length}/100). Fini : ${P}ok`);
      case 'song': job = { k: 'song' }; return say('Envoyez le fichier MP3. Il deviendra la musique du site.');
      case 'utilisateur': {
        const l = Object.entries(db.users).map(([i, u]) => `${u.name}${u.username ? ' @' + u.username : ''} - ${i}`);
        return say(`${l.length} utilisateur(s)\n` + l.join('\n').slice(0, 3900));
      }
      case 'prefix':
        if (!/^[^\s\w]{1,3}$/.test(arg)) return say(`Exemple : ${P}prefix !   (1 à 3 symboles)`);
        db.prefix = arg; save(); return say(`Nouveau préfixe : ${arg}  (/menu marche toujours)`);
      case 'p': db.private = !db.private; save(); return say(db.private ? 'Communauté PRIVÉE : invisible pour les visiteurs non connectés, inscriptions fermées.' : 'Communauté PUBLIQUE : inscriptions ouvertes.');
      case 'liste': return say(db.posts.map(p => `${p.id} - ${(p.desc || 'sans description').slice(0, 50)}`).join('\n').slice(0, 3900) || 'Aucune publication.');
      case 'suppr': {
        const n = db.posts.length; db.posts = db.posts.filter(p => p.id !== arg); save();
        return say(db.posts.length < n ? 'Publication supprimée.' : `ID introuvable. Voir ${P}liste`);
      }
    }
    if (!job || !['desc', 'link'].includes(job.step)) return say(`Commande inconnue. ${P}menu`);
  }
  if (!job) return say(`${P}menu pour voir les commandes.`);
  const med = mediaOf(m);
  const get = async () => ({ url: await download(med.id, med.ext), type: med.type, gif: !!med.gif });
  switch (job.k) {
    case 'pbt':
      if (job.step === 'media') {
        if (!med || med.type === 'audio') return say('Envoyez une photo, vidéo ou GIF.');
        if (job.media.length >= 10) return say(`10 maximum. Tapez ${P}ok`);
        job.media.push(await get()); return say(`Reçu (${job.media.length}). Encore un fichier, ou ${P}ok`);
      }
      if (!text) return say('Envoyez du texte.');
      if (job.step === 'desc') { job.desc = text.toLowerCase() === 'non' ? '' : text; job.step = 'link'; return say('Envoyez le lien du bouton Acheter (https://...) ou : non'); }
      if (text.toLowerCase() !== 'non' && !/^https?:\/\/\S+$/i.test(text)) return say('Le lien doit commencer par https:// (ou écrivez : non)');
      db.posts.unshift({ id: id().slice(0, 6), media: job.media, desc: job.desc, link: text.toLowerCase() === 'non' ? '' : text, at: Date.now() });
      job = null; save(); return say('Publié sur le site.');
    case 'prof': {
      if (med?.type === 'image') db.profile.photo = (await get()).url;
      else if (/^nom\s*:/i.test(text)) db.profile.name = text.replace(/^nom\s*:\s*/i, '');
      else if (/^bio\s*:/i.test(text)) db.profile.bio = text.replace(/^bio\s*:\s*/i, '');
      else return say('Une photo, ou nom: ..., ou bio: ...');
      job = null; save(); return say('Profil mis à jour.');
    }
    case 'story':
      if (!med || med.type === 'audio') return say('Envoyez une photo ou vidéo.');
      db.stories.push({ ...(await get()), at: Date.now() }); save(); return say(`Story ajoutée. Une autre, ou ${P}ok`);
    case 'bg':
      if (med?.type !== 'image') return say('Envoyez une image.');
      if (db.backgrounds.length >= 100) return say('Limite de 100 images atteinte.');
      db.backgrounds.push(await get()); save(); return say(`Image ajoutée (${db.backgrounds.length}/100). Une autre, ou ${P}ok`);
    case 'song':
      if (med?.type !== 'audio') return say('Envoyez un fichier audio (MP3).');
      db.songs.push(await get()); job = null; save(); return say('Musique mise en ligne.');
    case 'pub': {
      if (!med && !text) return say('Message vide.');
      db.messages.push({ id: id(), admin: true, text: text || m.caption || '', media: med ? await get() : null, at: Date.now() });
      job = null; save(); return say('Envoyé dans la communauté.');
    }
  }
}

let queue = Promise.resolve();
async function poll() {
  for (;;) {
    try {
      const ups = await tg('getUpdates', { offset: db.offset, timeout: 30, allowed_updates: ['message'] });
      for (const u of ups) {
        db.offset = u.update_id + 1;
        if (u.message) queue = queue.then(() => onMessage(u.message)).catch(e => {
          console.error(e.message);
          return tg('sendMessage', { chat_id: u.message.chat.id, text: 'Erreur : ' + e.message + '\n(Telegram limite les fichiers des bots à 20 Mo)' }).catch(() => {});
        });
      }
      if (ups.length) { await queue; save(); }
    } catch (e) { console.error('bot :', e.message); await new Promise(r => setTimeout(r, 4000)); }
  }
}

// ---------- API du site ----------
const codes = new Map();
const json = (res, code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
function body(req, max) {
  return new Promise((ok, no) => {
    const c = []; let n = 0;
    req.on('data', d => { n += d.length; if (n > max) no(new Error('Fichier trop lourd (20 Mo max)')); else c.push(d); });
    req.on('end', () => ok(Buffer.concat(c))); req.on('error', no);
  });
}
function who(req) {
  const s = db.sessions[(req.headers.authorization || '').replace('Bearer ', '')];
  return s && db.users[s] ? s : null;
}
function serve(req, res, file) {
  fs.stat(file, (e, st) => {
    if (e || !st.isFile()) { res.writeHead(404); return res.end('404'); }
    const h = { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'accept-ranges': 'bytes', 'x-content-type-options': 'nosniff' };
    let a = 0, b = st.size - 1, code = 200;
    const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
    if (m && (m[1] || m[2])) {
      if (m[1]) { a = +m[1]; if (m[2]) b = Math.min(+m[2], b); } else a = Math.max(0, st.size - +m[2]);
      if (a > b) { res.writeHead(416); return res.end(); }
      code = 206; h['content-range'] = `bytes ${a}-${b}/${st.size}`;
    }
    h['content-length'] = b - a + 1; res.writeHead(code, h);
    fs.createReadStream(file, { start: a, end: b }).pipe(res);
  });
}

async function api(req, res, p) {
  const me = who(req);
  if (p === '/api/site') return json(res, 200, { profile: db.profile, posts: db.posts,
    stories: db.stories.filter(s => Date.now() - s.at < 864e5), backgrounds: db.backgrounds, song: db.songs.at(-1)?.url || null });
  if (p === '/api/code' && req.method === 'POST') {
    if (!botOn) return json(res, 503, { error: "Le bot n'est pas encore configuré." });
    const { tid } = JSON.parse(await body(req, 2000));
    if (!/^\d{4,15}$/.test(tid)) return json(res, 400, { error: 'ID invalide' });
    if (db.private && !db.users[tid] && tid !== ADMIN) return json(res, 403, { error: 'La communauté est privée.' });
    if (Date.now() - (codes.get(tid)?.at || 0) < 30000) return json(res, 429, { error: 'Attendez 30 secondes.' });
    const code = String(crypto.randomInt(100000, 1000000));
    try { await tg('sendMessage', { chat_id: tid, text: 'Votre code de connexion : ' + code }); }
    catch { return json(res, 400, { error: "Ouvrez d'abord le bot et appuyez sur Démarrer, puis réessayez." }); }
    codes.set(tid, { code, at: Date.now(), tries: 0 });
    return json(res, 200, {});
  }
  if (p === '/api/login' && req.method === 'POST') {
    const { tid, code } = JSON.parse(await body(req, 2000)), c = codes.get(tid);
    if (!c || Date.now() - c.at > 6e5 || ++c.tries > 5 || c.code !== code) return json(res, 400, { error: 'Code incorrect ou expiré' });
    codes.delete(tid);
    if (db.private && !db.users[tid] && tid !== ADMIN) return json(res, 403, { error: 'La communauté est privée.' });
    const ch = await tg('getChat', { chat_id: tid });
    let photo = null;
    try {
      const ph = await tg('getUserProfilePhotos', { user_id: +tid, limit: 1 });
      if (ph.photos[0]) photo = await download(ph.photos[0][0].file_id, '.jpg');
    } catch {}
    db.users[tid] = { name: [ch.first_name, ch.last_name].filter(Boolean).join(' ') || tid, username: ch.username || '', photo };
    const s = crypto.randomBytes(24).toString('hex'); db.sessions[s] = tid; save();
    return json(res, 200, { session: s, me: tid });
  }
  if (p === '/api/messages') {
    if (req.method === 'GET') {
      if (db.private && !me) return json(res, 403, { error: 'La communauté est privée.' });
      return json(res, 200, { me, messages: db.messages.slice(-300).map(x => ({ ...x, user: x.admin ? null : db.users[x.uid] })),
        members: Object.values(db.users).map(u => ({ name: u.name, username: u.username })) });
    }
    if (req.method === 'POST') {
      if (!me) return json(res, 401, { error: 'Connectez-vous' });
      const type = (req.headers['content-type'] || '').split(';')[0];
      let text = '', media = null;
      if (type === 'application/json') text = String(JSON.parse(await body(req, 20000)).text || '').trim().slice(0, 4000);
      else {
        if (!EXT[type]) return json(res, 415, { error: 'Type de fichier non accepté' });
        media = { url: store(await body(req, 20 << 20), EXT[type]), type: type.split('/')[0] };
      }
      if (!text && !media) return json(res, 400, { error: 'Message vide' });
      db.messages.push({ id: id(), uid: me, text, media, at: Date.now() }); save();
      return json(res, 200, {});
    }
  }
  json(res, 404, { error: 'Introuvable' });
}

http.createServer((req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  if (p.startsWith('/api/')) return api(req, res, p).catch(e => json(res, 400, { error: e.message }));
  if (/^\/uploads\/[a-f0-9]+\.[a-z0-9]+$/.test(p)) return serve(req, res, path.join(UP, path.basename(p)));
  if (p === '/' || p === '/index.html') return serve(req, res, path.join(__dirname, 'public/index.html'));
  if (/^\/img\/[\w.-]+$/.test(p)) return serve(req, res, path.join(__dirname, 'public/img', path.basename(p)));
  res.writeHead(404); res.end('404');
}).listen(PORT, () => {
  console.log('Site : http://localhost:' + PORT);
  if (!botOn) return console.log('Bot éteint : mettez votre token dans config.json');
  if (!ADMIN) console.log('admin_id est vide : envoyez /id au bot, puis mettez le nombre dans config.json');
  poll();
});
