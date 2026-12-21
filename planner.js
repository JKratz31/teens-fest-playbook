// Show rundown planner (staff site, #plan). Every row and every staff idea is its own document in
// the Firestore 'plan' collection, so several group heads can edit at once without overwriting
// each other. If the database says no (rules not updated) it saves on this device instead, and
// uploads that copy the first time the database accepts it.
import { db, esc, siteName, parentOf, score } from './fb.js';
import { collection, doc, setDoc, updateDoc, deleteDoc, onSnapshot, writeBatch } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const $ = s => document.querySelector(s);
const root = $('#planner');
const COL = 'plan', KEY = 'tf-plan';
// Parts every show has. nc = happens before the show, so it isn't counted in the total.
const SEED = [
  ['walkin','🎵','Walk-in music',{nc:true}],
  ['opening','🎭','Opening sketch'],
  ['tnl','📰','Teens Night Live (TNL)'],
  ['plaque','🪵','Show the plaque'],
  ['thanks','🙏','Thank-yous']
];
const NEW = {video:['🎞️','What\'s the video?'], script:['🎭','What\'s the skit or script?'], other:['✨','What is it?']};
const HINT = {'🎞️':NEW.video[1], '🎭':NEW.script[1]};

let docs = new Map(), posts = [], local = false, unsub = null, ready = false, filter = 'all', dragging = false, focusId = null;
const rows = () => [...docs.values()].filter(d => d.t === 'row').sort((a,b) => a.ord - b.ord || (a.id < b.id ? -1 : 1));
const own = () => [...docs.values()].filter(d => d.t === 'idea').sort((a,b) => b.at - a.at);
const goal = () => docs.get('_meta')?.goal || 60;
const newId = () => doc(collection(db, COL)).id;

/* ---------- saving ---------- */
const readLocal = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch(e) { return null; } };
function keepLocal(){ try { localStorage.setItem(KEY, JSON.stringify([...docs.values()])); } catch(e) {} draw(); }
function status(t, bad){ const el = $('#planState'); if(el){ el.textContent = t; el.classList.toggle('err', !!bad); } }
async function save(fn){
  status('Saving…');
  try { await fn(); status('✓ Saved'); }
  catch(err){ status('⚠️ Didn\'t save. Check your internet and try again.', true); }
}
const strip = ({id, ...d}) => d;
function put(d){ if(local){ docs.set(d.id, d); keepLocal(); return; } save(() => setDoc(doc(db, COL, d.id), strip(d))); }
function patch(id, f){ if(!docs.has(id)) return; if(local){ Object.assign(docs.get(id), f); keepLocal(); return; } save(() => updateDoc(doc(db, COL, id), f)); }
function drop(id){ if(local){ docs.delete(id); keepLocal(); return; } save(() => deleteDoc(doc(db, COL, id))); }

const seedDocs = () => [{id:'_meta', t:'meta', goal:60}, ...SEED.map(([id,e,title,x],i) => ({id, t:'row', e, title, secs:null, notes:'', link:'', src:'', ord:(i+1)*1000, ...x}))];
let seeding = false;
async function seed(){
  if(seeding) return; seeding = true;
  const b = writeBatch(db);
  (readLocal() || seedDocs()).forEach(d => b.set(doc(db, COL, d.id), strip(d)));
  try { await b.commit(); localStorage.removeItem(KEY); } catch(err) { useLocal(); }
}
function useLocal(){
  local = true; ready = true;
  docs = new Map((readLocal() || seedDocs()).map(d => [d.id, d]));
  draw(); status('Saved on this device only');
}
function start(){
  if(unsub) unsub();
  local = false; seeding = false;
  unsub = onSnapshot(collection(db, COL), snap => {
    if(!snap.docs.some(d => d.id === '_meta')){ if(!snap.metadata.fromCache) seed(); return; }
    docs = new Map(snap.docs.map(d => [d.id, {...d.data(), id:d.id}])); ready = true; draw();
  }, err => { if(err.code === 'permission-denied') useLocal(); else { root.innerHTML = '<div class="empty">⚠️ Couldn\'t load the rundown. Check your internet and reload.</div>'; } });
}
document.addEventListener('tf:staffin', start);
document.addEventListener('tf:staffout', () => { if(unsub) unsub(); unsub = null; docs = new Map(); ready = false; root.innerHTML = ''; });
document.addEventListener('tf:items', e => { posts = e.detail || []; if(ready) drawIdeas(); });

/* ---------- time ---------- */
// "3:30", "3" (minutes), "3.5", "45s", ":45" -> seconds. '' -> null. Anything else -> undefined.
export function parseTime(s){
  s = String(s).trim().toLowerCase(); let m;
  if(!s) return null;
  if((m = s.match(/^(\d*):([0-5]\d)$/))) return Number(m[1] || 0)*60 + Number(m[2]);
  if((m = s.match(/^(\d+)\s*(?:s|secs?|seconds?)$/))) return Number(m[1]);
  if((m = s.match(/^(\d+(?:\.\d+)?)\s*(?:m|mins?|minutes?)?$/))) return Math.round(Number(m[1])*60);
}
const clock = s => s == null ? '' : `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
const words = s => { const h = Math.floor(s/3600), m = Math.floor(s%3600/60), x = s%60; return [h && `${h} hr`, (m || !h && !x) && `${m} min`, x && `${x} sec`].filter(Boolean).join(' '); };

/* ---------- draw ---------- */
function shell(){
  root.innerHTML = `
  <div class="total"><div><span class="lbl">Total show time</span><b id="planTotal">0 min</b><span id="planMiss"></span></div>
    <div class="goalbox"><label>Goal <input type="text" inputmode="numeric" id="planGoal" maxlength="3" aria-label="Goal in minutes"> min</label><span class="meter"><i id="planMeter"></i></span></div></div>
  <div class="block"><h3>📋 Final show rundown <small id="planState" class="planstate" role="status"></small></h3>
    <div class="planhead" aria-hidden="true"><span></span><span></span><span>What</span><span>Notes</span><span>Length</span><span></span></div>
    <ol class="plan" id="planRows"></ol>
    <div class="addbar"><button type="button" class="btn" data-new="video">➕ Video</button><button type="button" class="btn ghost" data-new="script">➕ Skit or script</button><button type="button" class="btn ghost" data-new="other">➕ Something else</button><button type="button" class="btn ghost" id="planPrint">🖨️ Print for the booth</button></div>
  </div>
  <div class="block"><h3>💡 Ideas to pick from</h3>
    <form class="quick" id="planIdea"><input type="text" name="text" maxlength="500" placeholder="Write down an idea and press Enter" aria-label="Your idea" autocomplete="off"><button class="btn" type="submit">Save idea</button></form>
    <div class="sort" role="group" aria-label="Filter ideas" id="planFilter"></div>
    <ul class="ideas pick" id="planIdeas"></ul>
  </div>
  <div class="toast" id="planToast" role="status" hidden></div>`;
}
const links = d => [...new Set([d.link, ...(`${d.title} ${d.notes}`.match(/https?:\/\/[^\s<>"]+/g) || [])].filter(u => /^https?:\/\//.test(u || '')))];
function rowEl(d){
  const li = document.createElement('li'); li.dataset.id = d.id;
  li.innerHTML = `<button type="button" class="grip" aria-label="Drag to reorder" title="Drag to reorder">⠿</button><span class="n"></span>
    <div class="what"><span class="e" aria-hidden="true">${esc(d.e)}</span><div><textarea data-f="title" rows="1" maxlength="500" aria-label="Name" placeholder="${esc(HINT[d.e] || NEW.other[1])}"></textarea><div class="links"></div></div></div>
    <textarea data-f="notes" rows="1" maxlength="2000" aria-label="Notes" placeholder="Who's filming, ideas, links…"></textarea>
    <div class="len">${d.nc ? '<small>Before the show</small>' : '<input type="text" data-f="secs" aria-label="Length" placeholder="min:sec" autocomplete="off"><small class="at"></small>'}</div>
    <div class="acts"><button type="button" data-mv="-1" aria-label="Move up">↑</button><button type="button" data-mv="1" aria-label="Move down">↓</button><button type="button" data-rm aria-label="Remove">✕</button></div>`;
  return li;
}
const grow = t => { t.style.height = 'auto'; if(t.scrollHeight) t.style.height = t.scrollHeight + 2 + 'px'; };
const growAll = () => root.querySelectorAll('.plan textarea').forEach(grow);
addEventListener('resize', growAll);
document.addEventListener('tf:view', e => { if(e.detail === 'plan') growAll(); });
function draw(){
  if(!ready || dragging) return;
  if(!$('#planRows')) shell();
  const ol = $('#planRows'), list = rows(), act = document.activeElement;
  const have = new Map([...ol.children].map(li => [li.dataset.id, li]));
  let at = 0, miss = 0;
  list.forEach((d, i) => {
    const li = have.get(d.id) || rowEl(d); have.delete(d.id);
    if(ol.children[i] !== li) ol.insertBefore(li, ol.children[i] || null);
    li.querySelector('.n').textContent = i + 1;
    li.querySelectorAll('[data-f]').forEach(f => {
      const v = f.dataset.f === 'secs' ? clock(d.secs) : d[f.dataset.f] || '';
      if(f !== act && !timers.has(d.id + f.dataset.f) && f.value !== v && !f.classList.contains('bad') && !(f.dataset.f === 'secs' && parseTime(f.value) === undefined)) f.value = v;
      if(f.tagName === 'TEXTAREA') grow(f);
    });
    li.querySelector('.links').innerHTML = links(d).map(u => `<a href="${esc(u)}" target="_blank" rel="noopener">🔗 Open ${esc(siteName(u))}</a>`).join('');
    const a = li.querySelector('.at');
    if(a){ a.textContent = at ? `starts ${clock(at)}` : ''; if(d.secs == null) miss++; at += d.secs || 0; }
    li.querySelector('[data-mv="-1"]').disabled = i === 0; li.querySelector('[data-mv="1"]').disabled = i === list.length - 1;
  });
  have.forEach(li => li.remove());
  // inserting a node drops its focus, so give it back
  if(act && act !== document.activeElement && ol.contains(act)) act.focus();
  $('#planTotal').textContent = words(at);
  $('#planMiss').textContent = miss ? `${miss} ${miss === 1 ? 'part has' : 'parts have'} no length yet` : 'Every part has a length';
  const g = $('#planGoal'); if(g !== act) g.value = goal();
  const m = $('#planMeter'); m.style.width = Math.min(100, at/60/goal()*100) + '%'; m.classList.toggle('over', at > goal()*60);
  if(focusId){ const f = ol.querySelector(`[data-id="${CSS.escape(focusId)}"] [data-f=title]`); if(f){ focusId = null; f.focus(); f.closest('li').scrollIntoView({block:'nearest'}); } }
  if(local) status('Saved on this device only');
  drawIdeas();
}
function drawIdeas(){
  const ul = $('#planIdeas'); if(!ul) return;
  const used = new Set(rows().map(r => r.src).filter(Boolean));
  const live = posts.filter(p => p.status === 'approved');
  const talk = id => live.filter(p => parentOf(p) === id);
  const camp = live.filter(p => !parentOf(p)).sort((a,b) => score(b) - score(a) || (b.up||0) - (a.up||0));
  const mine = own();
  $('#planFilter').innerHTML = [['all','Everything'],['camp',`🏕️ Campers' top ideas (${camp.length})`],['own',`✍️ Our ideas (${mine.length})`]].map(([k,l]) => `<button type="button" data-pf="${k}" class="${filter===k?'on':''}" aria-pressed="${filter===k}">${l}</button>`).join('');
  const btn = id => used.has(id) ? '<span class="inshow">✓ In the show</span>' : `<button type="button" class="btn" data-use="${esc(id)}">➕ Add to show</button>`;
  const mineHTML = filter === 'camp' ? '' : mine.map(d => `<li class="idea"><div><div class="t">${esc(d.text)}</div><div class="meta">✍️ Our idea</div></div><div class="votes">${btn(d.id)}<button type="button" class="x" data-rmidea="${esc(d.id)}" aria-label="Delete this idea">✕</button></div></li>`).join('');
  const campHTML = filter === 'own' ? '' : camp.map((p,i) => {
    const c = talk(p.id);
    return `<li class="idea"><div><div class="t">${p.kind === 'reel' ? `📱 ${esc(p.text) || `${esc(siteName(p.url))} video`}` : esc(p.text)}</div><div class="meta">#${i+1} · 👍 ${p.up||0} 👎 ${p.down||0}${p.name ? ` · ${esc(p.name)}` : ''}${p.kind === 'reel' ? ` · <a href="${esc(p.url)}" target="_blank" rel="noopener">Watch it</a>` : ''}</div>${c.length ? `<details class="talk"><summary>💬 ${c.length} ${c.length === 1 ? 'comment' : 'comments'}</summary>${c.map(x => `<p><b>${esc(x.name || 'Someone')}:</b> ${esc(x.text)}</p>`).join('')}</details>` : ''}</div><div class="votes">${btn(p.id)}</div></li>`;
  }).join('');
  const html = mineHTML + campHTML || '<li class="empty">Nothing here yet. Write an idea above, or approve some camper posts.</li>';
  if(ul.dataset.html !== html){ ul.innerHTML = html; ul.dataset.html = html; }
}

/* ---------- edit ---------- */
const timers = new Map();
// quiet = still typing, so don't complain about a half-typed length yet
function commit(f, quiet){
  const li = f.closest('li'), id = li.dataset.id, k = f.dataset.f, key = id + k;
  clearTimeout(timers.get(key)); timers.delete(key);
  const d = docs.get(id); if(!d) return;
  let v = k === 'title' ? f.value.replace(/\s*\n\s*/g, ' ') : f.value;
  if(k === 'secs'){ v = parseTime(v); if(v === undefined && quiet) return; f.classList.toggle('bad', v === undefined); if(v === undefined){ status('Type the length like 3:30', true); return; } }
  if((d[k] ?? (k === 'secs' ? null : '')) !== v) patch(id, {[k]: v});
}
root.addEventListener('input', e => {
  const f = e.target; if(!f.dataset.f) return;
  if(f.tagName === 'TEXTAREA') grow(f);
  if(f.dataset.f === 'secs') f.classList.remove('bad');
  const key = f.closest('li').dataset.id + f.dataset.f;
  clearTimeout(timers.get(key)); timers.set(key, setTimeout(() => commit(f, true), 600));
});
root.addEventListener('focusout', e => {
  if(e.target.dataset.f){ commit(e.target); if(e.target.dataset.f === 'secs' && !e.target.classList.contains('bad')) e.target.value = clock(parseTime(e.target.value)); }
  if(e.target.id === 'planGoal'){ const n = parseInt(e.target.value, 10); if(n > 0 && n !== goal()) patch('_meta', {goal: n}); else e.target.value = goal(); }
});
addEventListener('pagehide', () => { const f = document.activeElement; if(f?.dataset?.f && root.contains(f)) commit(f); });
// Enter works like a spreadsheet: from a length to the next length, from a name to that row's length.
root.addEventListener('keydown', e => {
  if(e.key !== 'Enter' || e.isComposing) return;
  if(e.target.id === 'planGoal'){ e.target.blur(); return; }
  const k = e.target.dataset.f; if(k !== 'title' && k !== 'secs') return;
  e.preventDefault();
  let li = e.target.closest('li'), next = k === 'title' ? li.querySelector('[data-f=secs]') : null;
  while(!next && (li = li.nextElementSibling)) next = li.querySelector('[data-f=secs]');
  if(next){ next.focus(); next.select(); } else e.target.blur();
});

const mid = (a, b) => a == null ? (b == null ? 1000 : b - 1000) : b == null ? a + 1000 : (a + b)/2;
// New videos go above TNL's closing parts: right before the plaque, or at the end if there isn't one.
function insertOrd(){
  const l = rows(); let i = l.findIndex(r => r.id === 'plaque' || r.id === 'thanks'); if(i < 0) i = l.length;
  return mid(l[i-1]?.ord, l[i]?.ord);
}
function addRow(x){
  const d = {id:newId(), t:'row', e:'🎞️', title:'', secs:null, notes:'', link:'', src:'', ord:insertOrd(), ...x};
  if(!x.src) focusId = d.id;
  put(d); return d;
}
function placeAt(id, i){
  const l = rows().filter(r => r.id !== id), ord = mid(l[i-1]?.ord, l[i]?.ord);
  patch(id, {ord});
}
let undoT;
function toast(msg, undo){
  const t = $('#planToast'); clearTimeout(undoT);
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button type="button">Undo</button>' : ''}`; t.hidden = false;
  if(undo) t.querySelector('button').onclick = () => { undo(); t.hidden = true; };
  undoT = setTimeout(() => { t.hidden = true; }, 7000);
}
root.addEventListener('submit', e => {
  if(e.target.id !== 'planIdea') return;
  e.preventDefault();
  const i = e.target.text, text = i.value.trim(); if(!text) return;
  i.value = ''; if(filter === 'camp') filter = 'all';
  put({id:newId(), t:'idea', text, at:Date.now()});
});
root.addEventListener('click', e => {
  const b = e.target.closest('button'); if(!b) return;
  const D = b.dataset, li = b.closest('#planRows li');
  if(D.new) addRow({e:NEW[D.new][0]});
  else if(D.pf){ filter = D.pf; drawIdeas(); }
  else if(D.use){
    const mine = docs.get(D.use), p = posts.find(x => x.id === D.use);
    if(rows().some(r => r.src === D.use) || !(mine || p)) return;
    const title = mine ? mine.text : p.text || `${siteName(p.url)} video`;
    const d = addRow({title, link: p?.kind === 'reel' ? p.url : '', src: D.use});
    toast('Added to the show', () => drop(d.id));
  }
  else if(D.rmidea){ const d = docs.get(D.rmidea); drop(D.rmidea); toast('Idea deleted', () => put(d)); }
  else if('rm' in D){ const d = {...docs.get(li.dataset.id)}; drop(d.id); toast(`Removed ${d.title || 'that part'}`, () => put(d)); }
  else if(D.mv){ const i = rows().findIndex(r => r.id === li.dataset.id); placeAt(li.dataset.id, i + Number(D.mv)); b.focus(); }
  else if(b.id === 'planPrint') printSheet();
});

/* ---------- drag to reorder (mouse and touch) ---------- */
root.addEventListener('pointerdown', e => {
  const g = e.target.closest('.grip'); if(!g || e.button) return;
  e.preventDefault();
  const li = g.closest('li'), ol = li.parentNode; let y = e.clientY, raf = 0;
  dragging = true; li.classList.add('drag');
  const place = () => {
    const others = [...ol.children].filter(x => x !== li);
    const before = others.find(x => { const r = x.getBoundingClientRect(); return y < r.top + r.height/2; }) || null;
    if(li.nextElementSibling !== before) ol.insertBefore(li, before);
  };
  const scroll = () => { const s = y < 110 ? -9 : y > innerHeight - 70 ? 9 : 0; if(s){ scrollBy(0, s); place(); } raf = requestAnimationFrame(scroll); };
  const move = ev => { y = ev.clientY; place(); };
  const end = ev => {
    cancelAnimationFrame(raf); removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
    li.classList.remove('drag'); dragging = false;
    const i = [...ol.children].indexOf(li), was = rows().findIndex(r => r.id === li.dataset.id);
    if(ev.type === 'pointerup' && i !== was && i >= 0) placeAt(li.dataset.id, i);
    draw();
  };
  addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  raf = requestAnimationFrame(scroll);
});

/* ---------- printable sheet with room to write cues ---------- */
function printSheet(){
  let at = 0, sheet = $('#sheet');
  if(!sheet){ sheet = document.createElement('div'); sheet.id = 'sheet'; document.body.append(sheet); }
  const body = rows().map((d,i) => { const s = d.nc ? 'Before' : clock(at) || '0:00'; if(!d.nc) at += d.secs || 0; return `<tr><td>${i+1}</td><td>${s}</td><td><b>${esc(d.title)}</b></td><td>${clock(d.secs)}</td><td>${esc(d.notes)}</td><td></td></tr>`; }).join('');
  sheet.innerHTML = `<h1>Teens Fest rundown</h1><p>Total: ${words(at)}. Write in when music, mics and lights change, then highlight it.</p><table><thead><tr><th>#</th><th>Starts</th><th>What</th><th>Length</th><th>Notes</th><th>Music / mics / lights</th></tr></thead><tbody>${body}</tbody></table>`;
  print();
}
