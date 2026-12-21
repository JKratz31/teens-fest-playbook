// Staff site: password gate, approving posts, who has access, and the 2026 page.
// Access: anyone with the staff password (checked by the Firestore rules), plus Jordan's Google
// account (OWNER) and emails in 'admins' from the earlier Google sign-in setup.
// The 2026 scripts and the camp code live in Firestore 'private/*', readable only by staff,
// so names from the real show never go into this public repo.
import { app, db, esc, siteName, ago, tm, parentOf } from './fb.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signInAnonymously, signOut, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { collection, doc, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const OWNER = 'jtkratz31@yahoo.com';
const BOARD_URL = new URL('board/', location.href.split('#')[0]).href;
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const auth = getAuth(app);
const $ = s => document.querySelector(s);
const gate = $('#signin');

let user = null, owner = false, code = null, unsubs = [], items = [], people = [];

/* ---------- password gate ---------- */
// Staff type the shared password. That signs the device in anonymously and saves the password
// to staffKeys/<uid>; the Firestore rules only accept the right password there, and treat any
// device with a staffKeys doc as staff. (Jordan's Google sign-in still works as owner too.)
let entering = false;
function lock(state){
  document.body.classList.add('locked');
  document.body.classList.remove('owner');
  const camper = `<p class="small">Camper? <a href="${esc(BOARD_URL)}">Go to the camper board →</a></p>`;
  const cards = {
    checking: `<h3>⏳ Checking…</h3>`,
    out: `<h3>🔐 Staff only</h3><p>For group heads and special events staff.</p><form id="pwform" class="pwform"><input type="password" name="pw" placeholder="Password" aria-label="Password" autocomplete="current-password" required><button class="btn" type="submit">Enter</button></form><p class="msg err" id="gmsg"></p>${camper}`,
    error: `<h3>⚠️ Couldn't connect</h3><p>Check your internet and reload the page.</p>`
  };
  gate.innerHTML = `<div class="gate">${cards[state]}</div>`;
  gate.querySelector('input')?.focus();
}
gate.addEventListener('submit', async e => {
  if(e.target.id !== 'pwform') return;
  e.preventDefault();
  const f = e.target, msg = $('#gmsg'), btn = f.querySelector('button'), pw = f.pw.value.trim();
  msg.textContent = ''; btn.disabled = true; entering = true;
  try {
    if(!auth.currentUser) await signInAnonymously(auth);
    await setDoc(doc(db, 'staffKeys', auth.currentUser.uid), {pw});
    await enter(auth.currentUser);
  } catch(err){
    msg.textContent = err.code === 'permission-denied' ? 'Wrong password. Try again.' : 'Couldn\'t connect. Check your internet and try again.';
    btn.disabled = false; f.pw.select();
  } finally { entering = false; }
});
document.addEventListener('click', e => { if(e.target.closest('[data-signout]')) signOut(auth); });

onAuthStateChanged(auth, async u => {
  user = u;
  if(entering) return;
  unsubs.forEach(f => f()); unsubs = [];
  if(!u){ document.dispatchEvent(new CustomEvent('tf:staffout')); lock('out'); return; }
  lock('checking');
  try { await enter(u); }
  catch(err){ lock(err.code === 'permission-denied' ? 'out' : 'error'); }
});

async function enter(u){
  const access = await getDoc(doc(db, 'private', 'access'));
  unsubs.forEach(f => f()); unsubs = [];
  owner = !u.isAnonymous && (u.email || '').toLowerCase() === OWNER;
  code = access.exists() ? access.data().campCode : null;
  document.body.classList.remove('locked');
  document.body.classList.toggle('owner', owner);
  $('#acct').innerHTML = `${u.isAnonymous ? '🔓 Staff' : esc(u.email)} · <button type="button" data-signout>Lock site</button>`;
  if(code) document.dispatchEvent(new CustomEvent('tf:staffcode', {detail: code}));
  document.dispatchEvent(new CustomEvent('tf:staffin'));
  drawShare(); watchItems(); watchPeople(); load2026();
}

/* ---------- share with campers ---------- */
function drawShare(){
  const el = $('#share'); if(!el) return;
  el.innerHTML = `<div class="sharebox">
    <div><span class="lbl">🔗 Camper board link</span><code>${esc(BOARD_URL)}</code><button type="button" class="btn ghost" data-copy="${esc(BOARD_URL)}">Copy link</button></div>
    <div><span class="lbl">🔑 Camp code</span><code>${esc(code || 'Not set yet')}</code>${code ? `<button type="button" class="btn ghost" data-copy="${esc(code)}">Copy code</button>` : ''}</div>
  </div>`;
}
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-copy]'); if(!b) return;
  try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = '✅ Copied'; } catch(err) { b.textContent = 'Select and copy it'; }
});

/* ---------- approve posts ---------- */
function watchItems(){
  if(!code) return drawAdmin();
  unsubs.push(onSnapshot(collection(db, 'boards', code, 'items'), snap => {
    items = snap.docs.map(d => ({id:d.id, ...d.data({serverTimestamps:'estimate'})})).sort((a,b) => tm(b)-tm(a));
    drawAdmin(); document.dispatchEvent(new CustomEvent('tf:items', {detail: items}));
  }, () => { items = null; drawAdmin(); }));
}
function adminRow(i){
  const on = parentOf(i), p = on && items.find(x => x.id === on);
  const what = on ? `💬 ${esc(i.text)}<small class="onpost">Comment on: ${p ? esc(p.text || siteName(p.url) + ' video') : 'a deleted post'}</small>`
    : i.kind === 'reel'
    ? `📱 <a href="${esc(i.url)}" target="_blank" rel="noopener">${esc(siteName(i.url))} link</a>${i.text ? ' · ' + esc(i.text) : ''}`
    : `💡 ${esc(i.text)}`;
  const btns = i.status === 'approved'
    ? `<button type="button" class="btn ghost" data-adm="pending">Hide</button>`
    : `<button type="button" class="btn" data-adm="approved">✅ Approve</button>`;
  return `<li class="idea" data-id="${esc(i.id)}"><div><div class="t">${what}</div><div class="meta">${i.name ? esc(i.name)+' · ' : ''}${ago(i.created)}${i.status==='approved' ? ` · 👍 ${i.up||0} 👎 ${i.down||0}` : ''}</div></div><div class="votes">${btns}<button type="button" class="btn ghost" data-adm="delete">🗑️ Delete</button></div></li>`;
}
function drawAdmin(){
  const el = $('#admin'); if(!el) return;
  const pend = (items || []).filter(i => i.status !== 'approved');
  document.querySelectorAll('[data-badge]').forEach(b => { b.textContent = pend.length || ''; b.hidden = !pend.length; });
  if(!code){ el.innerHTML = '<div class="empty">The board isn\'t set up yet.</div>'; return; }
  if(items === null){ el.innerHTML = '<div class="empty">⚠️ Couldn\'t load posts. Reload the page.</div>'; return; }
  const live = items.filter(i => i.status === 'approved');
  el.innerHTML = `<div class="block"><h3>⏳ Waiting for approval (${pend.length})</h3>${pend.length ? `<ul class="ideas">${pend.map(adminRow).join('')}</ul>` : '<div class="empty">🎉 All caught up. Nothing to approve.</div>'}</div>
    <div class="block"><h3>✅ Live on the board (${live.length})</h3>${live.length ? `<ul class="ideas">${live.map(adminRow).join('')}</ul>` : '<div class="empty">Nothing approved yet.</div>'}</div>`;
}
document.addEventListener('click', async e => {
  const b = e.target.closest('#admin [data-adm]'); if(!b) return;
  const act = b.dataset.adm, ref = doc(db, 'boards', code, 'items', b.closest('[data-id]').dataset.id);
  if(act === 'delete' && b.dataset.sure !== '1'){ b.dataset.sure = '1'; b.textContent = 'Tap again to delete'; return; }
  b.disabled = true;
  try { if(act === 'delete'){ const kids = items.filter(x => parentOf(x) === ref.id); await deleteDoc(ref); await Promise.all(kids.map(k => deleteDoc(doc(db, 'boards', code, 'items', k.id)))); } else await updateDoc(ref, {status: act}); }
  catch(err){ b.disabled = false; b.textContent = 'Didn\'t work. Try again'; }
});

/* ---------- who has access (owner only) ---------- */
function watchPeople(){
  if(!owner) return drawPeople();
  unsubs.push(onSnapshot(collection(db, 'admins'), snap => { people = snap.docs.map(d => d.id).sort(); drawPeople(); }, () => drawPeople()));
}
function drawPeople(){
  const el = $('#people'); if(!el) return;
  if(!owner){ el.innerHTML = '<div class="empty">Only Jordan can add or remove people.</div>'; return; }
  el.innerHTML = `<form class="compose" id="addperson"><label for="pemail"><b>➕ Add someone</b></label><div class="row"><input type="email" id="pemail" name="email" placeholder="Their Google email" required autocomplete="off"><button class="btn" type="submit">Give access</button></div><p class="msg"></p></form>
    <ul class="ideas">
      <li class="idea"><div><div class="t">👑 ${esc(OWNER)}</div><div class="meta">You · can add and remove people</div></div></li>
      ${people.map(p => `<li class="idea" data-email="${esc(p)}"><div><div class="t">👤 ${esc(p)}</div><div class="meta">Can see everything and approve posts</div></div><div class="votes"><button type="button" class="btn ghost" data-rm>Remove</button></div></li>`).join('')}
    </ul>`;
}
document.addEventListener('submit', async e => {
  if(e.target.id !== 'addperson') return;
  e.preventDefault();
  const f = e.target, msg = f.querySelector('.msg'), email = f.email.value.trim().toLowerCase();
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){ msg.className = 'msg err'; msg.textContent = 'That doesn\'t look like an email.'; return; }
  try { await setDoc(doc(db, 'admins', email), {added: serverTimestamp()}); f.reset(); msg.className = 'msg'; msg.textContent = `✅ Added. Send them this site's link and tell them to sign in with ${email}.`; }
  catch(err){ msg.className = 'msg err'; msg.textContent = 'Couldn\'t add them. Try again.'; }
});
document.addEventListener('click', async e => {
  const b = e.target.closest('#people [data-rm]'); if(!b) return;
  const email = b.closest('[data-email]').dataset.email;
  if(b.dataset.sure !== '1'){ b.dataset.sure = '1'; b.textContent = 'Tap again to remove'; return; }
  b.disabled = true;
  try { await deleteDoc(doc(db, 'admins', email)); } catch(err){ b.disabled = false; b.textContent = 'Didn\'t work'; }
});

/* ---------- 2026 page ---------- */
const fileURL = (b64, type) => URL.createObjectURL(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], {type}));
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
function scriptHTML(paras){
  return paras.map(p => {
    if(p === 0) return '<div class="gap"></div>';
    const html = p.r.map(({t,b,u}) => {
      let h = esc(t).replace(/\*[^*\n]+\*/g, m => `<span class="cue">${m}</span>`);
      if(u) h = `<u>${h}</u>`;
      if(b) h = `<b>${h}</b>`;
      return h;
    }).join('');
    return `<p class="${p.a}${p.h ? ' hd' : ''}">${html}</p>`;
  }).join('');
}
// No camper names here: this file is public.
const RUN26 = [
  ['🎵','Walk-in music while camp sits down','Run-Around (Blues Traveler) · No Roots (Alice Merton) · Ain\'t It Fun (Paramore) · Houdini (Dua Lipa)','Music'],
  ['🎭','Opening sketch: who\'s running the show?','Ends with everyone: "Live from Camp Taconic… it\'s the first annual Teens Fest!!"','Live'],
  ['🎞️','First videos','Friends intro, then two campers come on stage and introduce each set: things that give you aura, phone call stereotypes, hot takes, Breakout, and more','Videos'],
  ['📰','Teens Night Live (TNL)','Two campers host. They walk on to "Rein Me In" (Sam Fender, Olivia Dean). Ends with "Training Season" (Dua Lipa), lights go black.','Live + slides'],
  ['🎞️','More videos','Alexa commercial, a "doom scroll" of short reels, Love Island, Bunk Moms. Same two campers introduce them.','Videos'],
  ['🪵','The plaque and thank-yous','The plaque comes out to "Tongue Tied" (GROUPLOVE), then two campers read the thank-yous','Live']
];
// files/2026.json is public (rundown and thank-yous; last names shortened to an initial, as Jordan asked).
// private/extra holds what must stay locked, as one JSON string: {deck:{view,download}, vimeo:"password hint"}.
// The TNL deck stays locked because it has photos of campers.
let extraP = null;
function loadExtra(){
  return extraP ||= Promise.all([
    fetch('files/2026.json').then(r => r.ok ? r.json() : {}).catch(() => ({})),
    getDoc(doc(db, 'private', 'extra')).then(s => s.exists() ? JSON.parse(s.data().json) : {}).catch(() => ({}))
  ]).then(([pub, priv]) => ({...pub, ...priv}));
}
async function load2026(){
  const el = $('#y2026'); if(!el) return;
  let d = null;
  try { const s = await getDoc(doc(db, 'private', 'y2026')); d = s.exists() ? s.data() : null; } catch(err) {}
  if(!d){
    el.innerHTML = owner && LOCAL
      ? '<div class="empty">The 2026 files aren\'t uploaded yet. <button type="button" class="btn" id="seed">⬆️ Upload 2026 files</button><p class="msg"></p></div>'
      : '<div class="empty">The 2026 files aren\'t uploaded yet.</div>';
    return;
  }
  const extra = await loadExtra();
  const run = RUN26.map(([e,s,sub,t],i) => `<li><span class="n">${i+1}</span><span aria-hidden="true">${e}</span><span>${esc(s)}<small>${esc(sub)}</small></span><span class="pill ${t.startsWith('Live')?'live':''}">${esc(t)}</span></li>`).join('');
  el.innerHTML = `
  <div class="block watch"><a class="btn" href="https://vimeo.com/1212948434" target="_blank" rel="noopener">▶️ Watch the full show on Vimeo</a>${extra.vimeo ? `<p>🔑 ${esc(extra.vimeo)}</p>` : ''}</div>
  <div class="block"><h3>📋 The rundown we ran</h3><ol class="run">${run}</ol></div>
  <div class="block"><h3>🎵 The playlist</h3>
    <div class="two"><iframe class="spotify" src="https://open.spotify.com/embed/playlist/5TMMhce4hcDkNaIgDRy3Js" title="Teens Fest playlist on Spotify" loading="lazy" allow="encrypted-media; fullscreen; picture-in-picture"></iframe>
    <div class="cards one"><div class="card"><span class="e">🚶</span><div><b>Walk-in</b><p>While camp comes into the Playhouse.</p></div></div><div class="card"><span class="e">🔧</span><div><b>TNL setup</b><p>Between the videos and the news desk.</p></div></div><div class="card"><span class="e">🪵</span><div><b>Plaque</b><p>While the plaque comes out at the end.</p></div></div></div></div>
  </div>
  <div class="block"><h3>📝 The rundown paper and scripts</h3>
    ${extra.rundown ? `<details class="script"><summary>📋 Show rundown we gave the booth</summary><div class="doc">${extra.rundown.map(l => !l ? '<div class="gap"></div>' : /^\[/.test(l) ? `<p><mark>${esc(l)}</mark></p>` : `<p>${esc(l).replace(/^([^:]{2,12}:)/, '<b>$1</b>')}</p>`).join('')}</div></details>` : ''}
    <details class="script"><summary>🎭 Opening sketch</summary><div class="doc">${scriptHTML(d.opening)}</div></details>
    <details class="script"><summary>📰 Teens Night Live (TNL)</summary><div class="doc">${scriptHTML(d.tnl)}</div></details>
    ${extra.thanks ? `<details class="script"><summary>🙏 Thank-you speech</summary><div class="doc">${extra.thanks.map(l => `<p class="center"><b>${esc(l.n)}:</b> ${esc(l.t)}</p>`).join('<div class="gap"></div>')}</div></details>` : ''}
  </div>
  <div class="block"><h3>⬇️ The 2026 files</h3><div class="files" data-files26></div></div>`;
  drawFiles(d, extra);
}
// The exact 2026 files. They have real names in them, so they come from the private database.
function drawFiles(d, x){
  const file = (e,t,p,href,name) => `<a class="file" href="${esc(href)}" ${name ? `download="${esc(name)}"` : 'target="_blank" rel="noopener"'}><span class="e">${e}</span><h3>${t}</h3><p>${p}</p><span class="go">${name ? 'Download .docx' : 'Download .pptx'}</span></a>`;
  const deck = /^https:\/\/docs\.google\.com\//.test(x.deck?.view || '') ? x.deck : null;
  const h = [
    file('📋','Show rundown','The paper we gave the booth: every video, song and intro in order.', 'files/Show-Rundown-2026.docx', 'Show Rundown - Teens Fest 2026.docx'),
    deck && file('📽️','TNL PowerPoint','The real 44 slides from the show. Big file, so give it a minute.', deck.download),
    file('📰','TNL script','The exact script.', fileURL(d.tnlDocx, DOCX), 'TNL Script - 2026.docx'),
    file('🎭','Opening script','The exact script.', fileURL(d.openingDocx, DOCX), 'Opening Script - First Annual Teens Fest.docx'),
    file('🙏','Thank-you speech','The exact speech.', 'files/Thank-Yous-2026.docx', 'Thank Yous - 2026.docx')
  ].filter(Boolean).join('');
  document.querySelectorAll('[data-files26]').forEach(el => { el.innerHTML = h; });
  document.querySelectorAll('[data-deck]').forEach(el => { el.innerHTML = (deck ? `<a class="btn" href="${esc(deck.view)}" target="_blank" rel="noopener">📽️ See last year's TNL slides</a><a class="btn ghost" href="${esc(deck.download)}" target="_blank" rel="noopener">⬇️ Download PowerPoint</a>` : '') + '<a class="btn ghost" href="#templates">📰 TNL script</a>'; });
  if(LOCAL && !x.deck) document.querySelectorAll('[data-files26]').forEach(el => el.insertAdjacentHTML('beforebegin', '<div class="note" style="margin-bottom:14px"><button type="button" class="btn" data-upextra>⬆️ Sign in as Jordan and add the TNL PowerPoint</button><p class="msg"></p></div>'));
}
// Localhost only: Jordan signs in with Google (owner) and private/extra.json goes to the database.
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-upextra]'); if(!b) return;
  const msg = b.nextElementSibling; b.disabled = true; entering = true; msg.textContent = 'Waiting for Google sign-in…';
  try {
    if((auth.currentUser?.email || '').toLowerCase() !== OWNER) await signInWithPopup(auth, new GoogleAuthProvider());
    msg.textContent = 'Uploading…';
    const json = await (await fetch('private/extra.json', {cache: 'no-store'})).text();
    JSON.parse(json);
    await setDoc(doc(db, 'private', 'extra'), {json});
    location.reload();
  } catch(err){ b.disabled = false; entering = false; msg.className = 'msg err'; msg.textContent = 'Upload failed: ' + (err.code || err.message); }
});
// One-time upload of the 2026 files from the gitignored private/2026.json (owner, on localhost only).
document.addEventListener('click', async e => {
  if(e.target.id !== 'seed') return;
  const b = e.target, msg = b.nextElementSibling; b.disabled = true; msg.textContent = 'Uploading…';
  try {
    const data = await (await fetch('private/2026.json', {cache: 'no-store'})).json();
    await setDoc(doc(db, 'private', 'y2026'), data.y2026);
    await setDoc(doc(db, 'private', 'access'), {campCode: data.campCode});
    location.reload();
  } catch(err){ b.disabled = false; msg.className = 'msg err'; msg.textContent = 'Upload failed: ' + (err.code || err.message); }
});
