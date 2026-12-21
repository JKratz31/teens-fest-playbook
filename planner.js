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
const TYPES = [['🎞️','Video'],['🎭','Skit'],['📰','News'],['🎤','Hosts'],['🎵','Music'],['🪵','Plaque'],['🙏','Thanks'],['✨','Other']];

let docs = new Map(), posts = [], local = false, unsub = null, ready = false, dragging = false;
const rows = () => [...docs.values()].filter(d => d.t === 'row').sort((a,b) => a.ord - b.ord || (a.id < b.id ? -1 : 1));
const own = () => [...docs.values()].filter(d => d.t === 'idea').sort((a,b) => a.at - b.at || (a.id < b.id ? -1 : 1));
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
    docs = new Map(snap.docs.map(d => [d.id, {...d.data(), id:d.id}])); ready = true; draw(); contacts();
  }, err => { if(err.code === 'permission-denied') useLocal(); else { root.innerHTML = '<div class="empty">⚠️ Couldn\'t load the rundown. Check your internet and reload.</div>'; } });
}
document.addEventListener('tf:staffin', start);
document.addEventListener('tf:staffout', () => { if(unsub) unsub(); unsub = null; docs = new Map(); blanks = []; ideaBlanks = []; ready = false; root.innerHTML = ''; contacts(); });
document.addEventListener('tf:items', e => { posts = e.detail || []; if(ready && !dragging) drawIdeas(); });

// Who to go to for things. Full names stay in the database (plan/_contacts), not in this public code.
const GROUPS = {editors:'🎬 Video editing', tnl:'📰 Writing the TNL script'};
function contacts(){
  const c = docs.get('_contacts');
  document.querySelectorAll('[data-contacts]').forEach(el => {
    const g = el.dataset.contacts.split(' ').filter(k => c?.[k]?.length); el.hidden = !g.length;
    el.innerHTML = g.length ? `<h3>🙋 Who to go to</h3><div class="contacts">${g.map(k => `<div><b>${GROUPS[k]}</b><ul class="people">${c[k].map(n => `<li>${esc(n)}</li>`).join('')}</ul></div>`).join('')}</div>` : '';
  });
}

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

/* ---------- blank rows ---------- */
// Like a spreadsheet, empty rows are always waiting. They only exist on this screen, with an id and
// a place already picked, and become real rows once something is typed in them.
let blanks = [], ideaBlanks = [];
const mid = (a, b) => a == null ? (b == null ? 1000 : b - 1000) : b == null ? a + 1000 : (a + b)/2;
const byOrd = (a,b) => a.ord - b.ord || (a.id < b.id ? -1 : 1);
const allRows = () => [...rows(), ...blanks].sort(byOrd);
const allIdeas = () => [...own(), ...ideaBlanks].sort((a,b) => a.at - b.at || (a.id < b.id ? -1 : 1));
const blank = ord => ({id:newId(), blank:true, e:'', ord});
// The blank rows sit above the plaque and thank-yous, since those always close the show.
function topUp(){
  blanks = blanks.filter(b => !docs.has(b.id)); ideaBlanks = ideaBlanks.filter(b => !docs.has(b.id));
  while(blanks.length < 5){
    const l = allRows(); let i = l.findIndex(r => r.id === 'plaque' || r.id === 'thanks'); if(i < 0) i = l.length;
    blanks.push(blank(mid(l[i-1]?.ord, l[i]?.ord)));
  }
  while(ideaBlanks.length < 3){ const l = allIdeas(); ideaBlanks.push({id:newId(), blank:true, text:'', at:Math.max(Date.now(), (l[l.length-1]?.at || 0) + 1)}); }
}

/* ---------- draw ---------- */
function shell(){
  root.innerHTML = `
  <div class="total"><div class="sum"><span>Total</span> <b id="planTotal">0 min</b></div>
    <div class="goalbox"><label>Goal <input type="text" inputmode="numeric" id="planGoal" maxlength="3" aria-label="Goal in minutes"> min</label><span class="meter"><i id="planMeter"></i></span></div>
    <span id="planMiss"></span><span id="planState" class="planstate" role="status"></span>
    <button type="button" class="btn" id="planPrint">🖨️ Print</button></div>
  <div class="sheets">
    <div class="sheet"><div class="planhead" aria-hidden="true"><span></span><span>Type</span><span>What</span><span>Length</span><span>Starts</span><span>Notes</span><span></span></div>
      <ol class="plan" id="planRows" aria-label="Show rundown"></ol>
      <p class="hint">Type in any empty row. <b>Enter</b> goes down, <b>Tab</b> goes across, and you can paste in rows from Excel or Google Sheets. Drag a row by its number to move it.</p></div>
    <aside class="side" aria-label="Ideas"><h3>✍️ Our ideas</h3><ul class="ilist" id="planOwn"></ul>
      <h3>🏕️ Camper ideas <small>most liked first</small></h3><ul class="ilist" id="planCamp"></ul></aside>
  </div>
  <div class="toast" id="planToast" role="status" hidden></div>`;
}
const links = d => [...new Set([d.link, ...(`${d.title} ${d.notes}`.match(/https?:\/\/[^\s<>"]+/g) || [])].filter(u => /^https?:\/\//.test(u || '')))];
function rowEl(d){
  const li = document.createElement('li'); li.dataset.id = d.id;
  const types = TYPES.some(t => t[0] === d.e) || !d.e ? TYPES : [[d.e,''], ...TYPES];
  li.innerHTML = `<button type="button" class="grip" aria-label="Move this row. Drag it, or use the up and down arrow keys." title="Drag to move"><span class="n"></span></button>
    <select data-f="e" aria-label="Type"><option value=""></option>${types.map(([e,l]) => `<option value="${esc(e)}">${esc(e)} ${l}</option>`).join('')}</select>
    <div class="what"><textarea data-f="title" rows="1" maxlength="500" aria-label="What"></textarea><span class="links"></span></div>
    ${d.nc ? '<span class="len"></span>' : '<input class="len" type="text" data-f="secs" aria-label="Length" autocomplete="off">'}
    <span class="at"></span>
    <textarea class="notes" data-f="notes" rows="1" maxlength="2000" aria-label="Notes"></textarea>
    <div class="acts"><button type="button" data-ins aria-label="Add an empty row below" title="Add an empty row below">＋</button><button type="button" data-rm aria-label="Remove this row" title="Remove this row">✕</button></div>`;
  return li;
}
function ideaEl(d){
  const li = document.createElement('li'); li.dataset.id = d.id;
  li.innerHTML = '<span class="use"></span><textarea data-f="text" rows="1" maxlength="500" aria-label="Idea"></textarea><button type="button" class="x" data-rmidea aria-label="Delete this idea" title="Delete this idea">✕</button>';
  return li;
}
const grow = t => { t.style.height = 'auto'; if(t.scrollHeight) t.style.height = t.scrollHeight + 'px'; };
const growAll = () => root.querySelectorAll('textarea').forEach(grow);
addEventListener('resize', growAll);
document.addEventListener('tf:view', e => { if(e.detail === 'plan') growAll(); });
document.fonts?.ready.then(growAll);
const show = (k, v) => k === 'secs' ? clock(v) : v || '';
// Update a list in place, one element per id, so whatever is being typed is never disturbed.
function sync(ol, list, make, each){
  const act = document.activeElement, had = ol.contains(act), have = new Map([...ol.children].map(li => [li.dataset.id, li]));
  list.forEach((d, i) => {
    const li = have.get(d.id) || make(d); have.delete(d.id);
    if(ol.children[i] !== li) ol.insertBefore(li, ol.children[i] || null);
    li.classList.toggle('blank', !!d.blank);
    li.querySelectorAll('[data-f]').forEach(f => {
      const k = f.dataset.f, v = show(k, d[k]);
      if(f !== act && !timers.has(d.id + k) && f.value !== v && !f.classList.contains('bad')) f.value = v;
      if(f.tagName === 'TEXTAREA') grow(f);
    });
    each(li, d);
  });
  have.forEach(li => li.remove());
  // moving an element drops its focus, so give it back
  if(had && act !== document.activeElement && ol.contains(act)) act.focus();
}
function draw(){
  if(!ready || dragging) return;
  if(!$('#planRows')) shell();
  topUp();
  let at = 0, miss = 0, n = 0, first = true;
  sync($('#planRows'), allRows(), rowEl, (li, d) => {
    li.querySelector('.n').textContent = d.blank ? '' : ++n;
    li.querySelector('[data-f=title]').placeholder = d.blank && first ? 'Add to the show' : '';
    if(d.blank) first = false;
    li.classList.toggle('bare', !d.notes);
    const ls = links(d).map(u => `<a href="${esc(u)}" target="_blank" rel="noopener" aria-label="Open on ${esc(siteName(u))}" title="Open on ${esc(siteName(u))}">🔗</a>`).join(''), box = li.querySelector('.links');
    if(box.dataset.html !== ls){ box.innerHTML = ls; box.dataset.html = ls; }
    li.querySelector('.at').textContent = d.blank ? '' : d.nc ? 'Before' : clock(at);
    if(!d.blank && !d.nc){ if(d.secs == null && d.title) miss++; at += d.secs || 0; }
  });
  $('#planTotal').textContent = words(at);
  $('#planMiss').textContent = miss ? `${miss} ${miss === 1 ? 'part needs' : 'parts need'} a length` : '';
  const g = $('#planGoal'); if(g !== document.activeElement) g.value = goal();
  const m = $('#planMeter'); m.style.width = Math.min(100, at/60/goal()*100) + '%'; m.classList.toggle('over', at > goal()*60);
  if(local) status('Saved on this device only');
  drawIdeas();
}
function drawIdeas(){
  if(!$('#planOwn')) return;
  topUp();
  const used = new Set(rows().map(r => r.src).filter(Boolean));
  const btn = id => used.has(id) ? '<span class="inshow" title="In the show" aria-label="In the show">✓</span>' : `<button type="button" class="add" data-use="${esc(id)}" aria-label="Add to the show" title="Add to the show">＋</button>`;
  let first = true;
  sync($('#planOwn'), allIdeas(), ideaEl, (li, d) => {
    const h = d.blank ? '' : btn(d.id), u = li.querySelector('.use');
    if(u.dataset.html !== h){ u.innerHTML = h; u.dataset.html = h; }
    li.querySelector('textarea').placeholder = d.blank && first ? 'Type an idea' : ''; if(d.blank) first = false;
  });
  const live = posts.filter(p => p.status === 'approved');
  const camp = live.filter(p => !parentOf(p)).sort((a,b) => score(b) - score(a) || (b.up||0) - (a.up||0));
  const ul = $('#planCamp'), open = new Set([...ul.querySelectorAll('details[open]')].map(d => d.dataset.id));
  const html = camp.map(p => {
    const c = live.filter(x => parentOf(x) === p.id);
    return `<li><span class="use">${btn(p.id)}</span><div class="ct">${p.kind === 'reel' ? `${esc(p.text) || `${esc(siteName(p.url))} video`} <a href="${esc(p.url)}" target="_blank" rel="noopener">▶ Watch</a>` : esc(p.text)}${c.length ? `<details data-id="${esc(p.id)}"><summary>💬 ${c.length} ${c.length === 1 ? 'comment' : 'comments'}</summary>${c.map(x => `<p><b>${esc(x.name || 'Someone')}:</b> ${esc(x.text)}</p>`).join('')}</details>` : ''}</div><span class="v">👍 ${p.up||0}<br>👎 ${p.down||0}</span></li>`;
  }).join('') || '<li class="none">Approved camper posts show up here.</li>';
  if(ul.dataset.html !== html){ ul.innerHTML = html; ul.dataset.html = html; ul.querySelectorAll('details').forEach(d => { d.open = open.has(d.dataset.id); }); }
}

/* ---------- edit ---------- */
const timers = new Map();
const NONE = {secs:null};
// quiet = still typing, so don't complain about a half-typed length yet
function commit(f, quiet){
  const li = f.closest('li'), id = li.dataset.id, k = f.dataset.f, key = id + k;
  clearTimeout(timers.get(key)); timers.delete(key);
  let v = k === 'title' || k === 'text' ? f.value.replace(/\s*\n\s*/g, ' ') : f.value;
  if(k === 'secs'){ v = parseTime(v); if(v === undefined && quiet) return; f.classList.toggle('bad', v === undefined); if(v === undefined){ status('Type the length like 3:30', true); return; } }
  const d = docs.get(id);
  if(d){ if((d[k] ?? (k in NONE ? NONE[k] : '')) !== v) patch(id, {[k]: v}); return; }
  if(v == null || !String(v).trim()) return;
  const b = blanks.find(x => x.id === id), i = ideaBlanks.find(x => x.id === id);
  const made = b ? newRow({id, ord:b.ord, [k]:v}) : i ? {id, t:'idea', text:v, at:i.at} : null;
  if(made){ docs.set(id, made); put(made); }
}
const newRow = x => ({t:'row', e:'🎞️', title:'', secs:null, notes:'', link:'', src:'', ...x});
root.addEventListener('input', e => {
  const f = e.target; if(!f.dataset.f) return;
  if(f.tagName === 'SELECT'){ commit(f); return; }
  if(f.tagName === 'TEXTAREA') grow(f);
  if(f.dataset.f === 'secs') f.classList.remove('bad');
  const key = f.closest('li').dataset.id + f.dataset.f;
  clearTimeout(timers.get(key)); timers.set(key, setTimeout(() => commit(f, true), 600));
});
// on phones a row's second line (start time, notes, buttons) opens when you tap the row
root.addEventListener('focusin', e => { const li = e.target.dataset.f && e.target.closest('#planRows li'); if(!li || li.classList.contains('open')) return; root.querySelector('.plan .open')?.classList.remove('open'); li.classList.add('open'); li.querySelectorAll('textarea').forEach(grow); });
root.addEventListener('focusout', e => {
  if(e.target.dataset.f){ commit(e.target); if(e.target.dataset.f === 'secs' && !e.target.classList.contains('bad')) e.target.value = clock(parseTime(e.target.value)); }
  if(e.target.id === 'planGoal'){ const n = parseInt(e.target.value, 10); if(n > 0 && n !== goal()) patch('_meta', {goal: n}); else e.target.value = goal(); }
});
addEventListener('pagehide', () => { const f = document.activeElement; if(f?.dataset?.f && root.contains(f)) commit(f); });
// Move around like a spreadsheet: Enter and the arrow keys go to the same column in the next row.
function step(f, dir){
  let li = f.closest('li'), to = null;
  while(!to && (li = dir > 0 ? li.nextElementSibling : li.previousElementSibling)) to = li.querySelector(`[data-f="${f.dataset.f}"]`);
  if(to){ to.focus(); to.select?.(); } return !!to;
}
root.addEventListener('keydown', e => {
  if(e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
  const f = e.target, dir = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
  if(f.classList.contains('grip') && dir){ e.preventDefault(); const id = f.closest('li').dataset.id, l = rows(), i = l.findIndex(r => r.id === id) + dir; if(i >= dir && i >= 0 && i < l.length && docs.has(id)) placeAt(id, i); return; }
  if(f.id === 'planGoal'){ if(e.key === 'Enter') f.blur(); return; }
  if(!f.dataset.f || f.tagName === 'SELECT') return;
  if(e.key === 'Enter'){ if(e.shiftKey && f.dataset.f === 'notes') return; e.preventDefault(); commit(f); step(f, e.shiftKey ? -1 : 1); return; }
  if(!dir || e.shiftKey) return;
  // in a cell with several lines, the arrows move through its text first
  const many = f.tagName === 'TEXTAREA' && f.clientHeight > 50, all = f.selectionStart === 0 && f.selectionEnd === f.value.length;
  if(!many || all || (dir < 0 ? f.selectionEnd === 0 : f.selectionStart === f.value.length)) if(step(f, dir)) e.preventDefault();
});

/* ---------- paste from Excel or Google Sheets ---------- */
function cells(t){
  const out = [[]]; let c = '', q = false;
  t = t.replace(/\r\n?/g, '\n').replace(/\n+$/, '');
  for(let i = 0; i < t.length; i++){
    const x = t[i];
    if(q){ if(x === '"'){ if(t[i+1] === '"'){ c += x; i++; } else q = false; } else c += x; }
    else if(x === '"' && !c && /\t/.test(t)) q = true;
    else if(x === '\t' || x === '\n'){ out[out.length-1].push(c.trim()); c = ''; if(x === '\n') out.push([]); }
    else c += x;
  }
  out[out.length-1].push(c.trim());
  return out.filter(r => r.some(Boolean));
}
root.addEventListener('paste', e => {
  const f = e.target, k = f.dataset?.f, t = e.clipboardData?.getData('text/plain') || '';
  if(!k || !/[\t\n]/.test(t.trim()) || k === 'notes' && !/\t/.test(t)) return;
  e.preventDefault();
  const grid = cells(t), id = f.closest('li').dataset.id, made = [];
  clearTimeout(timers.get(id + k)); timers.delete(id + k);
  if(k === 'text'){
    const l = allIdeas(), i = l.findIndex(x => x.id === id), base = l[i].at, next = l.slice(i+1).find(x => !x.blank)?.at ?? base + 1000;
    const lines = grid.map(r => r.filter(Boolean).join(' ').slice(0,500));
    lines.forEach((text, n) => made.push(n || !l[i].blank && l[i].text ? {id:newId(), t:'idea', text, at:base + (next-base)*(n+1)/(lines.length+1)} : {id, t:'idea', text, at:base}));
  } else {
    const cols = ['title','secs','notes'], from = cols.indexOf(k), l = allRows(), i = l.findIndex(x => x.id === id);
    const next = l.slice(i+1).find(x => !x.blank)?.ord ?? l[i].ord + 1000;
    // the first line fills this row; the rest become new rows under it, so nothing gets overwritten
    grid.forEach((r, n) => {
      const x = {};
      r.slice(0, cols.length - from).forEach((v, c) => { const kk = cols[from + c]; if(kk !== 'secs') x[kk] = v.slice(0, kk === 'title' ? 500 : 2000); else { const s = parseTime(v.replace(/^0+:(\d+:\d\d)$/, '$1')); if(s != null) x.secs = s; } });
      made.push(n ? newRow({id:newId(), ord:l[i].ord + (next - l[i].ord)*n/grid.length, ...x}) : l[i].blank ? newRow({id, ord:l[i].ord, ...x}) : {...l[i], ...x});
    });
  }
  const old = made.map(d => docs.get(d.id)).filter(Boolean), oldIds = new Set(old.map(d => d.id));
  // clear the other empty rows out of the way so what was pasted stays together
  if(k === 'text') ideaBlanks = []; else blanks = [];
  f.blur(); putAll(made);
  toast(`Pasted ${made.length} ${made.length === 1 ? 'row' : 'rows'}`, () => putAll(old, made.filter(d => !oldIds.has(d.id))));
});
function putAll(set, del = []){
  if(local){ del.forEach(d => docs.delete(d.id)); set.forEach(d => docs.set(d.id, d)); keepLocal(); return; }
  save(() => { const b = writeBatch(db); set.forEach(d => b.set(doc(db, COL, d.id), strip(d))); del.forEach(d => b.delete(doc(db, COL, d.id))); return b.commit(); });
}

// An added idea takes the first empty row.
function addRow(x){
  const act = document.activeElement?.closest?.('li')?.dataset.id;
  const b = [...blanks].sort(byOrd).find(r => r.id !== act && ![...timers.keys()].some(t => t.startsWith(r.id))) || blank(mid(rows().at(-1)?.ord));
  const d = newRow({id:b.id, ord:b.ord, ...x});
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
root.addEventListener('click', e => {
  const b = e.target.closest('button'); if(!b) return;
  const D = b.dataset, li = b.closest('#planRows li');
  if(D.use){
    const mine = docs.get(D.use), p = posts.find(x => x.id === D.use);
    if(rows().some(r => r.src === D.use) || !(mine || p)) return;
    const title = mine ? mine.text : p.text || `${siteName(p.url)} video`;
    const d = addRow({title, link: p?.kind === 'reel' ? p.url : '', src: D.use});
    toast('Added to the show', () => drop(d.id));
  }
  else if('rmidea' in D){ const d = docs.get(b.closest('li').dataset.id); if(!d) return; drop(d.id); toast('Idea deleted', () => put(d)); }
  else if('ins' in D){
    const l = allRows(), i = l.findIndex(r => r.id === li.dataset.id), n = blank(mid(l[i].ord, l[i+1]?.ord));
    blanks.push(n); draw(); root.querySelector(`[data-id="${CSS.escape(n.id)}"] [data-f=title]`).focus();
  }
  else if('rm' in D){ if(!docs.has(li.dataset.id)){ blanks = blanks.filter(x => x.id !== li.dataset.id); draw(); return; } const d = {...docs.get(li.dataset.id)}; drop(d.id); toast(`Removed ${d.title || 'that part'}`, () => put(d)); }
  else if(b.id === 'planPrint') printSheet();
});

/* ---------- drag to reorder (mouse and touch) ---------- */
root.addEventListener('pointerdown', e => {
  const g = e.target.closest('.grip'); if(!g || e.button || g.closest('.blank')) return;
  e.preventDefault(); if(document.activeElement?.dataset?.f) document.activeElement.blur();
  const li = g.closest('li'), was = li.nextElementSibling, ol = li.parentNode; let y = e.clientY, raf = 0;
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
    const ord = x => x && allRows().find(r => r.id === x.dataset.id)?.ord;
    if(ev.type === 'pointerup' && li.isConnected && li.nextElementSibling !== was) patch(li.dataset.id, {ord: mid(ord(li.previousElementSibling), ord(li.nextElementSibling))});
    draw();
  };
  addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  raf = requestAnimationFrame(scroll);
});

/* ---------- printable sheet with room to write cues ---------- */
function printSheet(){
  let at = 0, sheet = $('#sheet');
  if(!sheet){ sheet = document.createElement('div'); sheet.id = 'sheet'; document.body.append(sheet); }
  const body = rows().filter(d => d.title || d.notes || d.secs).map((d,i) => { const s = d.nc ? 'Before' : clock(at) || '0:00'; if(!d.nc) at += d.secs || 0; return `<tr><td>${i+1}</td><td>${s}</td><td><b>${esc(d.title)}</b></td><td>${clock(d.secs)}</td><td>${esc(d.notes)}</td><td></td></tr>`; }).join('');
  sheet.innerHTML = `<h1>Teens Fest rundown</h1><p>Total: ${words(at)}. Write in when music, mics and lights change, then highlight it.</p><table><thead><tr><th>#</th><th>Starts</th><th>What</th><th>Length</th><th>Notes</th><th>Music / mics / lights</th></tr></thead><tbody>${body}</tbody></table>`;
  print();
}
