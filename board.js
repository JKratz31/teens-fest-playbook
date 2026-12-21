// Shared idea board + reels feed, stored in Firebase (Firestore) at boards/<camp code>/items.
// The database rules only allow that one code. New posts start as 'pending' and only show up
// once a staff member approves them on the staff site's #admin page (see staff.js).
import { db, esc, siteName, ago, tm, parentOf, score, embedFor } from './fb.js';
import { collection, addDoc, updateDoc, doc, onSnapshot, increment, serverTimestamp, query, where } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

// On the staff site (body data-mode="staff") the camp code comes from staff.js after sign-in.
// On the camper board, campers type the code once per device.
const STAFF = document.body.dataset.mode === 'staff';
const store = {get(k){try{return localStorage.getItem(k)}catch(e){return null}}, set(k,v){try{v==null?localStorage.removeItem(k):localStorage.setItem(k,v)}catch(e){}}};
let votes = {}; try { votes = JSON.parse(store.get('tf-votes') || '{}') || {}; } catch(e) { votes = {}; }

let code = STAFF ? null : store.get('tf-code');
let name = store.get('tf-name') || '';
let items = [];        // every approved post, both kinds
let comments = [];     // approved comments
const full = new Set();  // leaderboard posts opened to show all their text
let openId = null, draft = '', sentNote = '';   // the one open comment box
let unsub = null;
let state = 'idle';    // idle | loading | ok | denied | error
const sortBy = {idea:'top', reel:'new', feed:'new'};
let show = 'all';      // camper feed filter: all | idea | reel
const snapMode = {reel:false};
const boards = [...document.querySelectorAll('.board')];

/* ---------- connect ---------- */
function connect(){
  if(unsub){ unsub(); unsub = null; }
  if(!code){ state = 'idle'; renderAll(); return; }
  state = 'loading'; renderAll();
  const q = query(collection(db, 'boards', code, 'items'), where('status', '==', 'approved'));
  unsub = onSnapshot(q, snap => {
    const before = items.map(i => i.id).join();
    const all = snap.docs.map(d => ({id:d.id, ...d.data({serverTimestamps:'estimate'})}));
    items = all.filter(i => !parentOf(i));
    comments = all.filter(parentOf).sort((a,b) => tm(a)-tm(b));
    const changed = before !== items.map(i => i.id).join() || state !== 'ok';
    state = 'ok';
    if(changed) renderAll(); else { updateCounts(); updateTalk(); boards.filter(b => b.dataset.kind === 'top').forEach(render); }
  }, err => {
    state = err.code === 'permission-denied' && !STAFF ? 'denied' : 'error';
    if(state === 'denied'){ code = null; store.set('tf-code', null); }
    renderAll();
  });
}

/* ---------- render ---------- */
function renderAll(){
  // the camper sign-in fills the whole screen, without the tabs or page titles
  if(!STAFF) document.body.classList.toggle('gated', state === 'idle' || state === 'denied' || !name);
  boards.forEach(render);
}
function render(el){
  const kind = el.dataset.kind;
  if(STAFF && state === 'idle'){ el.innerHTML = '<div class="empty">Loading the board…</div>'; return; }
  if(!STAFF && (state === 'idle' || state === 'denied' || !name)){
    const need = state === 'idle' || state === 'denied', bad = state === 'denied';
    el.innerHTML = `<form data-act="code" class="enter"><img src="../images/logo.svg" alt="" width="96" height="96"><h1>Teens Fest</h1><p class="tagline">Teens Film Festival</p>
      <input type="text" name="who" maxlength="40" placeholder="First and last name" aria-label="First and last name" autocomplete="name" autocapitalize="words" value="${esc(name)}" required>
      ${need ? `<input type="password" name="code" placeholder="Password" aria-label="Password" autocomplete="off" autocapitalize="characters" ${bad ? 'aria-invalid="true"' : ''} required>` : ''}
      <p class="msg err" role="alert" ${bad ? '' : 'hidden'}>Wrong password. Ask your group head.</p>
      <button class="btn" type="submit">Go</button><p class="small">Your name shows on what you post.</p></form>`;
    return;
  }
  if(state === 'loading'){ el.innerHTML = '<div class="empty">Loading the board…</div>'; return; }
  if(state === 'error'){ el.innerHTML = '<div class="empty">⚠️ Couldn\'t reach the board. Check your internet and reload the page.</div>'; return; }

  const who = `<div class="who">${name ? `Posting as <b>${esc(name)}</b>` : 'Posting without a name'} ${STAFF ? `<button type="button" data-act="name">${name ? 'Change name' : 'Add your name'}</button>` : '<button type="button" data-act="logout">Log out</button>'}</div>`;
  const compose = kind === 'idea'
    ? `<form class="compose" data-act="post"><label for="t-idea"><b>✍️ New idea</b></label><textarea id="t-idea" name="text" maxlength="500" placeholder="e.g. A fake cooking show where the chef only uses dining hall food" required></textarea><div class="row"><button class="btn" type="submit">Post idea</button></div><p class="msg"></p></form>`
    : `<form class="compose" data-act="post"><label for="u-reel"><b>🔗 Add a reel</b></label><input type="url" id="u-reel" name="url" maxlength="400" placeholder="Paste an Instagram, TikTok or YouTube link" required><div class="row"><input type="text" name="text" id="t-reel" maxlength="200" placeholder="Why it's funny or how we'd use it (optional)"><button class="btn" type="submit">Add reel</button></div><p class="msg"></p></form>`;
  // camper board: one form for ideas and links, and one mixed feed
  if(kind === 'post'){
    el.innerHTML = who + `<form class="compose" data-act="post"><label for="t-post"><b>💡 What's your idea?</b></label><textarea id="t-post" name="text" maxlength="500" placeholder="e.g. A fake cooking show where the chef only uses dining hall food"></textarea><label for="u-post"><b>🔗 Got a reel or video for it?</b> <span style="color:var(--mute)">(optional)</span></label><input type="url" id="u-post" name="url" maxlength="400" placeholder="Paste an Instagram, TikTok or YouTube link"><button class="btn" type="submit">Send it in</button><p class="msg" role="status"></p></form>`;
    return;
  }
  if(kind === 'top'){
    const was = document.activeElement?.closest?.('.talkbox') && el.contains(document.activeElement);
    const list = [...items].sort((a,b) => score(b)-score(a) || (b.up||0)-(a.up||0) || tm(a)-tm(b));
    el.innerHTML = list.length ? `<ol class="ranks">${list.map((i,n) => `<li><span class="rank">${n+1}</span><div><div class="t ${full.has(i.id)?'full':''}" data-full="${esc(i.id)}">${i.kind === 'reel' ? `📱 ${esc(i.text) || `${esc(siteName(i.url))} video`}` : esc(i.text)}</div><div class="meta">${i.name ? `<span>${esc(i.name)}</span>` : ''}${i.kind === 'reel' ? `<a href="${esc(i.url)}" target="_blank" rel="noopener">▶ Watch</a>` : ''}${talkBtn(i, 'mini')}</div></div>${voteBtns(i)}</div>${talkHTML(i)}</li>`).join('')}</ol>`
      : '<div class="empty">No posts yet. <a href="#post">Post the first one!</a></div>';
    if(was) focusTalk(el);
    return;
  }
  if(kind === 'feed'){
    const list = sorted(items.filter(i => show === 'all' || i.kind === show), 'feed');
    const chip = (k,l) => `<button type="button" data-show="${k}" class="${show===k?'on':''}" aria-pressed="${show===k}">${l}</button>`;
    const bar = `<div class="sort" role="group" aria-label="Filter" style="margin-top:0">${chip('all','All')}${chip('idea','💡 Ideas')}${chip('reel','📱 Reels')}<button type="button" data-sort="${sortBy.feed==='top'?'new':'top'}" style="margin-left:auto">${sortBy.feed==='top'?'🔥 Top':'🕒 New'}</button></div>`;
    el.innerHTML = bar + (list.length
      ? `<ul class="mixed">${list.map(i => i.kind === 'idea' ? ideaHTML(i) : `<li>${reelHTML(i)}</li>`).join('')}</ul>`
      : '<div class="empty">Nothing here yet. <a href="#post">Post the first one!</a></div>');
    return;
  }
  const mine = items.filter(i => i.kind === kind);
  const sortbar = `<div class="sort" role="group" aria-label="Sort"><button type="button" data-sort="top" class="${sortBy[kind]==='top'?'on':''}">🔥 Top</button><button type="button" data-sort="new" class="${sortBy[kind]==='new'?'on':''}">🕒 New</button>${kind==='reel' ? `<button type="button" data-act="snap" class="${snapMode.reel?'on':''}">📱 Scroll mode</button>` : ''}<span style="align-self:center;color:var(--mute);font-size:14px;margin-left:6px">${mine.length} ${kind==='idea' ? (mine.length===1?'idea':'ideas') : (mine.length===1?'reel':'reels')}</span></div>`;
  const list = sorted(mine, kind);
  const body = !list.length
    ? `<div class="empty">${kind==='idea' ? '💭 No ideas yet. Post the first one!' : '📱 No reels yet. Paste a link to add the first one.'}</div>`
    : kind === 'idea'
      ? `<ul class="ideas">${list.map(ideaHTML).join('')}</ul>`
      : `<div class="feed ${snapMode.reel?'snap':''}">${list.map(reelHTML).join('')}</div>`;
  el.innerHTML = who + compose + sortbar + body;
}
function sorted(list, kind){
  return [...list].sort(sortBy[kind] === 'top' ? (a,b) => score(b)-score(a) || tm(b)-tm(a) : (a,b) => tm(b)-tm(a));
}
const talkBtn = (i, cls) => `<button type="button" class="${cls} talkbtn" data-talk="${esc(i.id)}" aria-label="Comments" aria-expanded="${openId===i.id}">💬 <span>${talkFor(i.id).length}</span></button>`;
const votesHTML = i => voteBtns(i) + talkBtn(i, 'vote') + '</div>';
// leaves the wrapper open so the comment button can sit inside it
function voteBtns(i){
  const v = votes[i.id] || 0;
  return `<div class="votes" data-id="${esc(i.id)}"><button type="button" class="vote up ${v===1?'on':''}" data-v="1" aria-label="Like" aria-pressed="${v===1}">👍 <span>${i.up||0}</span></button><button type="button" class="vote down ${v===-1?'on':''}" data-v="-1" aria-label="Dislike" aria-pressed="${v===-1}">👎 <span>${i.down||0}</span></button>`;
}
const talkFor = id => comments.filter(c => parentOf(c) === id);
const talkList = id => talkFor(id).map(c => `<p><b>${esc(c.name || 'Someone')}:</b> ${esc(c.text)}</p>`).join('') || '<p class="none">No comments yet.</p>';
const talkHTML = i => `<div class="talkbox" data-for="${esc(i.id)}" ${openId===i.id?'':'hidden'}>${openId===i.id ? talkInner(i.id) : ''}</div>`;
const talkInner = id => `<div class="talklist">${talkList(id)}</div><form data-act="comment"><input type="text" name="text" maxlength="300" placeholder="Add a comment" aria-label="Add a comment" autocomplete="off" value="${esc(draft)}" required><button class="btn" type="submit">Send</button></form><p class="msg" role="status">${esc(sentNote)}</p>`;
function focusTalk(el){ const f = el.querySelector('.talkbox:not([hidden]) input'); if(f){ f.focus(); f.setSelectionRange(f.value.length, f.value.length); } }
// refresh comments without rebuilding the page (that would restart playing videos)
function updateTalk(){
  document.querySelectorAll('.talkbtn').forEach(b => { b.querySelector('span').textContent = talkFor(b.dataset.talk).length; b.setAttribute('aria-expanded', openId === b.dataset.talk); });
  document.querySelectorAll('.talkbox').forEach(x => {
    const on = x.dataset.for === openId; x.hidden = !on;
    if(!on) x.innerHTML = ''; else if(!x.firstChild) x.innerHTML = talkInner(openId); else x.querySelector('.talklist').innerHTML = talkList(openId);
  });
}
const ideaHTML = i => `<li class="idea"><div><div class="t">${esc(i.text)}</div><div class="meta">${i.name ? esc(i.name)+' · ' : ''}${ago(i.created)}</div></div>${votesHTML(i)}${talkHTML(i)}</li>`;
function reelHTML(i){
  const em = embedFor(i.url);
  const frame = em
    ? `<iframe src="${esc(em.src)}" title="${esc(em.site)} reel" loading="lazy" scrolling="no" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`
    : `<div class="linkonly"><div><span class="e">🔗</span><p>This link can't play here.</p><p><a class="btn ghost" href="${esc(i.url)}" target="_blank" rel="noopener">Open on ${esc(siteName(i.url))}</a></p></div></div>`;
  return `<article class="reel" data-id="${esc(i.id)}"><div class="frame ${em ? em.site.toLowerCase() : ''}">${frame}</div><div class="foot"><div class="cap">${esc(i.text)}<small>${i.name ? esc(i.name)+' · ' : ''}${ago(i.created)} · <a href="${esc(i.url)}" target="_blank" rel="noopener">Open on ${esc(siteName(i.url))}</a></small></div>${votesHTML(i)}</div>${talkHTML(i)}</article>`;
}
function updateCounts(){
  items.forEach(i => document.querySelectorAll(`.votes[data-id="${CSS.escape(i.id)}"]`).forEach(box => {
    const v = votes[i.id] || 0;
    const [up, down] = box.querySelectorAll('.vote');
    up.querySelector('span').textContent = i.up || 0; down.querySelector('span').textContent = i.down || 0;
    up.classList.toggle('on', v===1); down.classList.toggle('on', v===-1);
    up.setAttribute('aria-pressed', v===1); down.setAttribute('aria-pressed', v===-1);
  }));
}

/* ---------- videos: pause once scrolled past, and only one at a time ---------- */
const touched = new Set();   // videos someone has tapped
function stopVideo(f){
  touched.delete(f); if(!f.isConnected) return;
  const say = m => f.contentWindow?.postMessage(m, '*');
  if(f.src.includes('youtube')) say('{"event":"command","func":"pauseVideo","args":""}');
  else if(f.src.includes('tiktok')) say({'x-tiktok-player':true, type:'pause'});
  else { const g = f.cloneNode(); f.replaceWith(g); seen.unobserve(f); seen.observe(g); return; }   // Instagram has no pause, so reload it
  f.blur();
}
const seen = new IntersectionObserver(es => es.forEach(e => { if(e.intersectionRatio < .4 && touched.has(e.target)) stopVideo(e.target); }), {threshold:[0,.4], rootMargin:'0px 0px -60px 0px'});
const watched = new WeakSet();
new MutationObserver(() => document.querySelectorAll('.reel iframe').forEach(f => { if(!watched.has(f)){ watched.add(f); seen.observe(f); } })).observe(document.querySelector('main'), {childList:true, subtree:true});
// a tap inside a video only shows up here as that video taking focus
function noteTap(){
  const f = document.activeElement; if(!f?.matches?.('.reel iframe') || touched.has(f)) return;
  [...touched].forEach(stopVideo); touched.add(f);
}
addEventListener('blur', () => setTimeout(noteTap)); setInterval(noteTap, 400);

/* ---------- actions ---------- */
document.addEventListener('submit', async e => {
  const f = e.target.closest('.board form'); if(!f) return;
  e.preventDefault();
  const el = f.closest('.board'); let kind = el.dataset.kind;
  if(f.dataset.act === 'code'){
    const n = f.who.value.trim().slice(0,40); if(!n) return;
    name = n; store.set('tf-name', name);
    if(f.code){ code = f.code.value.trim().replace(/\s+/g,'').toUpperCase(); store.set('tf-code', code); connect(); } else renderAll();
    return;
  }
  if(f.dataset.act === 'comment'){
    const text = f.text.value.trim(), on = f.closest('.talkbox').dataset.for, b = f.querySelector('button'), m = f.nextElementSibling; if(!text) return;
    b.disabled = true; m.className = 'msg'; m.textContent = 'Sending…';
    try {
      const ref = await addDoc(collection(db, 'boards', code, 'items'), {kind:'idea', text: text.slice(0,300), url:'comment:' + on, name: (name || (STAFF ? 'Group head' : '')).slice(0,40), up:0, down:0, status:'pending', created: serverTimestamp()});
      if(STAFF) await updateDoc(ref, {status:'approved'});
      draft = ''; sentNote = STAFF ? '' : '✅ Sent! It shows up once a group head approves it.';
      f.reset(); f.text.value = ''; m.textContent = sentNote;
    } catch(err){ m.className = 'msg err'; m.textContent = 'Couldn\'t send that. Check your internet and try again.'; }
    finally { b.disabled = false; }
    return;
  }
  const msg = f.querySelector('.msg'), btn = f.querySelector('button[type=submit]');
  let text = (f.text?.value || '').trim();
  let url = (f.url?.value || '').trim();
  if(kind === 'post'){
    if(!url && /^https?:\/\/\S+$/.test(text)){ url = text; text = ''; }   // link pasted in the idea box
    if(!text && !url){ msg.className = 'msg err'; msg.textContent = 'Type an idea or paste a link first.'; return; }
    kind = url ? 'reel' : 'idea';
  }
  if(kind === 'reel'){
    try { const u = new URL(url); if(!/^https?:$/.test(u.protocol)) throw 0; } catch(_) { msg.textContent = 'That doesn\'t look like a link. Copy it from the app\'s Share button.'; msg.className = 'msg err'; return; }
  }
  btn.disabled = true; msg.className = 'msg'; msg.textContent = 'Posting…';
  try {
    await addDoc(collection(db, 'boards', code, 'items'), {kind, text: text.slice(0, 500), url: kind==='reel' ? url : '', name: name.slice(0,40), up:0, down:0, status:'pending', created: serverTimestamp()});
    f.reset(); msg.textContent = STAFF ? '✅ Sent! Approve it on the Approve page.' : '✅ Sent! Everyone can see it once a group head approves it.';
  } catch(err) {
    msg.className = 'msg err'; msg.textContent = 'Couldn\'t post that. Check your internet and try again.';
  } finally { btn.disabled = false; }
});

document.addEventListener('click', async e => {
  const b = e.target.closest('.board button'); if(!b) return;
  const el = b.closest('.board'), kind = el.dataset.kind;
  if(b.dataset.talk){ openId = openId === b.dataset.talk ? null : b.dataset.talk; draft = ''; sentNote = ''; updateTalk(); if(openId) focusTalk(el); return; }
  if(b.dataset.show){ show = b.dataset.show; render(el); return; }
  if(b.dataset.sort){ sortBy[kind] = b.dataset.sort; render(el); return; }
  if(b.dataset.act === 'snap'){ snapMode.reel = !snapMode.reel; render(el); return; }
  if(b.dataset.act === 'logout'){ code = null; name = ''; store.set('tf-code', null); store.set('tf-name', null); connect(); return; }
  if(b.dataset.act === 'name' && STAFF){
    const who = b.closest('.who');
    who.innerHTML = `<form data-act="setname" style="display:flex;gap:8px;flex-wrap:wrap;width:100%"><input type="text" id="name-${kind}" maxlength="40" placeholder="Your first name" value="${esc(name)}" style="flex:1;min-width:160px"><button class="btn" type="button" data-act="savename">Save</button></form>`;
    who.querySelector('input').focus(); return;
  }
  if(b.dataset.act === 'savename'){ const n = b.form.querySelector('input').value.trim().slice(0,40); if(!n && !STAFF) return; name = n; store.set('tf-name', name || null); renderAll(); return; }
  if(b.dataset.v){
    const id = b.closest('.votes').dataset.id, want = Number(b.dataset.v), prev = votes[id] || 0;
    const next = prev === want ? 0 : want;
    const delta = {};
    if(prev === 1) delta.up = increment(-1);
    if(prev === -1) delta.down = increment(-1);
    if(next === 1) delta.up = increment(1);
    if(next === -1) delta.down = increment(1);
    votes[id] = next; if(!next) delete votes[id]; store.set('tf-votes', JSON.stringify(votes));
    updateCounts();
    try { await updateDoc(doc(db, 'boards', code, 'items', id), delta); }
    catch(err) { if(prev) votes[id] = prev; else delete votes[id]; store.set('tf-votes', JSON.stringify(votes)); updateCounts(); }
  }
});
document.addEventListener('click', e => { const t = e.target.closest('[data-full]'); if(t) full[t.classList.toggle('full') ? 'add' : 'delete'](t.dataset.full); });
document.addEventListener('input', e => { if(e.target.matches('.talkbox input')) draft = e.target.value; });
document.addEventListener('keydown', e => {
  if(e.key === 'Enter' && e.target.matches('.who input')){ e.preventDefault(); e.target.form.querySelector('[data-act=savename]').click(); }
});

if(STAFF) document.addEventListener('tf:staffcode', e => { code = e.detail; connect(); });
connect();
