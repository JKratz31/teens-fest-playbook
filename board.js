// Shared idea board + reels feed, stored in Firebase (Firestore) at boards/<camp code>/items.
// The database rules only allow that one code. New posts start as 'pending' and only show up
// once a staff member approves them on the staff site's #admin page (see staff.js).
import { db, esc, siteName, ago, tm } from './fb.js';
import { collection, addDoc, updateDoc, doc, onSnapshot, increment, serverTimestamp, query, where } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

// On the staff site (body data-mode="staff") the camp code comes from staff.js after sign-in.
// On the camper board, campers type the code once per device.
const STAFF = document.body.dataset.mode === 'staff';
const store = {get(k){try{return localStorage.getItem(k)}catch(e){return null}}, set(k,v){try{v==null?localStorage.removeItem(k):localStorage.setItem(k,v)}catch(e){}}};
let votes = {}; try { votes = JSON.parse(store.get('tf-votes') || '{}') || {}; } catch(e) { votes = {}; }

let code = STAFF ? null : store.get('tf-code');
let name = store.get('tf-name') || '';
let items = [];        // every post, both kinds
let unsub = null;
let state = 'idle';    // idle | loading | ok | denied | error
const sortBy = {idea:'top', reel:'new', feed:'new'};
let show = 'all';      // camper feed filter: all | idea | reel
const snapMode = {reel:false};
const boards = [...document.querySelectorAll('.board')];

/* ---------- reel links -> embeds ---------- */
function embedFor(url){
  let u; try { u = new URL(url); } catch(e) { return null; }
  const h = u.hostname.replace(/^www\.|^m\./, '');
  let m;
  if(h.endsWith('instagram.com') && (m = u.pathname.match(/^\/(?:reels?|p|tv)\/([\w-]+)/))) return {src:`https://www.instagram.com/reel/${m[1]}/embed`, site:'Instagram'};
  if(h.endsWith('tiktok.com') && (m = u.pathname.match(/\/video\/(\d+)/))) return {src:`https://www.tiktok.com/embed/v2/${m[1]}`, site:'TikTok'};
  if(h === 'youtu.be' && (m = u.pathname.match(/^\/([\w-]{6,})/))) return {src:`https://www.youtube-nocookie.com/embed/${m[1]}`, site:'YouTube'};
  if(h.endsWith('youtube.com')){
    if((m = u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{6,})/))) return {src:`https://www.youtube-nocookie.com/embed/${m[1]}`, site:'YouTube'};
    if(u.searchParams.get('v')) return {src:`https://www.youtube-nocookie.com/embed/${encodeURIComponent(u.searchParams.get('v'))}`, site:'YouTube'};
  }
  return null;
}

/* ---------- connect ---------- */
function connect(){
  if(unsub){ unsub(); unsub = null; }
  if(!code){ state = 'idle'; renderAll(); return; }
  state = 'loading'; renderAll();
  const q = query(collection(db, 'boards', code, 'items'), where('status', '==', 'approved'));
  unsub = onSnapshot(q, snap => {
    const before = items.map(i => i.id).join();
    items = snap.docs.map(d => ({id:d.id, ...d.data({serverTimestamps:'estimate'})}));
    const changed = before !== items.map(i => i.id).join() || state !== 'ok';
    state = 'ok';
    if(changed) renderAll(); else updateCounts();
  }, err => {
    state = err.code === 'permission-denied' ? 'denied' : 'error';
    if(state === 'denied' && !STAFF){ code = null; store.set('tf-code', null); }
    renderAll();
  });
}

/* ---------- render ---------- */
function renderAll(){ boards.forEach(render); }
function render(el){
  const kind = el.dataset.kind;
  if(STAFF && state === 'idle'){ el.innerHTML = '<div class="empty">Loading the board…</div>'; return; }
  if(state === 'idle' || state === 'denied'){
    el.innerHTML = `<div class="gate"><h3>🔑 Enter the camp code</h3><p class="lead" style="font-size:16px">Group heads share the code with the Teens and counselors. You only need to type it once on each device.</p>
      <form data-act="code"><input type="password" name="code" id="code-${kind}" placeholder="Camp code" autocomplete="off" inputmode="numeric" required><button class="btn" type="submit">Open the board</button></form>
      <p class="msg ${state==='denied'?'err':''}">${state==='denied' ? "That code didn't work. Check it with your group head." : ''}</p></div>`;
    return;
  }
  if(state === 'loading'){ el.innerHTML = '<div class="empty">Loading the board…</div>'; return; }
  if(state === 'error'){ el.innerHTML = '<div class="empty">⚠️ Couldn\'t reach the board. Check your internet and reload the page.</div>'; return; }

  const who = `<div class="who">${name ? `Posting as <b>${esc(name)}</b>` : 'Posting without a name'} <button type="button" data-act="name">${name ? 'Change name' : 'Add your name'}</button>${STAFF ? '' : ' · <button type="button" data-act="logout">Lock board</button>'}</div>`;
  const compose = kind === 'idea'
    ? `<form class="compose" data-act="post"><label for="t-idea"><b>✍️ New idea</b></label><textarea id="t-idea" name="text" maxlength="500" placeholder="e.g. A fake cooking show where the chef only uses dining hall food" required></textarea><div class="row"><button class="btn" type="submit">Post idea</button></div><p class="msg"></p></form>`
    : `<form class="compose" data-act="post"><label for="u-reel"><b>🔗 Add a reel</b></label><input type="url" id="u-reel" name="url" maxlength="400" placeholder="Paste an Instagram, TikTok or YouTube link" required><div class="row"><input type="text" name="text" id="t-reel" maxlength="200" placeholder="Why it's funny or how we'd use it (optional)"><button class="btn" type="submit">Add reel</button></div><p class="msg"></p></form>`;
  // camper board: one form for ideas and links, and one mixed feed
  if(kind === 'post'){
    el.innerHTML = who + `<form class="compose" data-act="post"><label for="t-post"><b>💡 What's your idea?</b></label><textarea id="t-post" name="text" maxlength="500" placeholder="e.g. A fake cooking show where the chef only uses dining hall food"></textarea><label for="u-post"><b>🔗 Got a reel or video for it?</b> <span style="color:var(--mute)">(optional)</span></label><input type="url" id="u-post" name="url" maxlength="400" placeholder="Paste an Instagram, TikTok or YouTube link"><button class="btn" type="submit">Send it in</button><p class="msg" role="status"></p></form>`;
    return;
  }
  if(kind === 'feed'){
    const list = sorted(items.filter(i => show === 'all' || i.kind === show), 'feed');
    const chip = (k,l) => `<button type="button" data-show="${k}" class="${show===k?'on':''}" aria-pressed="${show===k}">${l}</button>`;
    const bar = `<div class="sort" role="group" aria-label="Filter" style="flex-wrap:wrap;margin-top:0">${chip('all','Everything')}${chip('idea','💡 Ideas')}${chip('reel','📱 Reels')}<button type="button" data-sort="${sortBy.feed==='top'?'new':'top'}" style="margin-left:auto">${sortBy.feed==='top'?'🔥 Top first':'🕒 New first'}</button></div>`;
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
function score(i){ return (i.up||0) - (i.down||0); }
function sorted(list, kind){
  return [...list].sort(sortBy[kind] === 'top' ? (a,b) => score(b)-score(a) || tm(b)-tm(a) : (a,b) => tm(b)-tm(a));
}
function votesHTML(i){
  const v = votes[i.id] || 0;
  return `<div class="votes" data-id="${esc(i.id)}"><button type="button" class="vote up ${v===1?'on':''}" data-v="1" aria-label="Like" aria-pressed="${v===1}">👍 <span>${i.up||0}</span></button><button type="button" class="vote down ${v===-1?'on':''}" data-v="-1" aria-label="Dislike" aria-pressed="${v===-1}">👎 <span>${i.down||0}</span></button></div>`;
}
const ideaHTML = i => `<li class="idea"><div><div class="t">${esc(i.text)}</div><div class="meta">${i.name ? esc(i.name)+' · ' : ''}${ago(i.created)}</div></div>${votesHTML(i)}</li>`;
function reelHTML(i){
  const em = embedFor(i.url);
  const frame = em
    ? `<iframe src="${esc(em.src)}" title="${esc(em.site)} reel" loading="lazy" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`
    : `<div class="linkonly"><div><span class="e">🔗</span><p>This link can't play here.</p><p><a class="btn ghost" href="${esc(i.url)}" target="_blank" rel="noopener">Open on ${esc(siteName(i.url))}</a></p></div></div>`;
  return `<article class="reel" data-id="${esc(i.id)}"><div class="frame">${frame}</div><div class="foot"><div class="cap">${i.text ? esc(i.text) : `<a href="${esc(i.url)}" target="_blank" rel="noopener">Open on ${esc(siteName(i.url))}</a>`}<small>${i.name ? esc(i.name)+' · ' : ''}${ago(i.created)}</small></div>${votesHTML(i)}</div></article>`;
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

/* ---------- actions ---------- */
document.addEventListener('submit', async e => {
  const f = e.target.closest('.board form'); if(!f) return;
  e.preventDefault();
  const el = f.closest('.board'); let kind = el.dataset.kind;
  if(f.dataset.act === 'code'){
    code = f.code.value.trim().replace(/\s+/g,''); if(!code) return;
    store.set('tf-code', code); connect(); return;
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
    f.reset(); msg.textContent = STAFF ? '✅ Sent! Approve it on the Approve page.' : '✅ Sent! It shows up in Scroll & vote once a group head approves it.';
  } catch(err) {
    msg.className = 'msg err'; msg.textContent = 'Couldn\'t post that. Check your internet and try again.';
  } finally { btn.disabled = false; }
});

document.addEventListener('click', async e => {
  const b = e.target.closest('.board button'); if(!b) return;
  const el = b.closest('.board'), kind = el.dataset.kind;
  if(b.dataset.show){ show = b.dataset.show; render(el); return; }
  if(b.dataset.sort){ sortBy[kind] = b.dataset.sort; render(el); return; }
  if(b.dataset.act === 'snap'){ snapMode.reel = !snapMode.reel; render(el); return; }
  if(b.dataset.act === 'logout'){ code = null; store.set('tf-code', null); connect(); return; }
  if(b.dataset.act === 'name'){
    const who = b.closest('.who');
    who.innerHTML = `<form data-act="setname" style="display:flex;gap:8px;flex-wrap:wrap;width:100%"><input type="text" id="name-${kind}" maxlength="40" placeholder="Your first name" value="${esc(name)}" style="flex:1;min-width:160px"><button class="btn" type="button" data-act="savename">Save</button></form>`;
    who.querySelector('input').focus(); return;
  }
  if(b.dataset.act === 'savename'){ name = b.form.querySelector('input').value.trim().slice(0,40); store.set('tf-name', name || null); renderAll(); return; }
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
document.addEventListener('keydown', e => {
  if(e.key === 'Enter' && e.target.matches('.who input')){ e.preventDefault(); e.target.form.querySelector('[data-act=savename]').click(); }
});

if(STAFF) document.addEventListener('tf:staffcode', e => { code = e.detail; connect(); });
connect();
