// Teens Fest Playbook: page switching, countdown, timeline, lists, checklist and the kickoff slideshow.
(() => {
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store = {get(k){try{return localStorage.getItem(k)}catch(e){return null}}, set(k,v){try{localStorage.setItem(k,v)}catch(e){}}};

/* ---------- pages ---------- */
const views = [...document.querySelectorAll('[data-view]')];
function route(){
  const id = (location.hash || '#home').slice(1);
  const v = views.find(x => x.dataset.view === id) || views[0];
  views.forEach(x => x.hidden = x !== v);
  document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === v.dataset.view));
  const h = v.querySelector('h2');
  document.title = v.dataset.view === 'home' ? 'Teens Fest Playbook' : `${h ? h.textContent : ''} · Teens Fest Playbook`;
  window.scrollTo(0, 0);
  document.dispatchEvent(new CustomEvent('tf:view', {detail: v.dataset.view}));
}
addEventListener('hashchange', route);

/* ---------- show date, countdown, timeline ---------- */
// [days before (start), days before (end), fixed label, what happens]
const TL = [[null,null,'Before camp','Meet the Directors and Playhouse staff. Get the kickoff slides ready. Teens and counselors start the idea board and reels.'],
[10,8,'','📽️ Kickoff slides and brainstorm with all the Teens'],
[8,7,'','👍 Pick the top ideas from the board and build the rundown'],
[7,7,'','🧑‍🤝‍🧑 Hand out jobs: hosts, anchors, writers, actors, plaque crew'],
[7,5,'','✍️ Write the video scripts, the opening and host lines. Film as soon as a script is ready'],
[7,3,'','🎥 Film and edit the videos. 🪵 Start the plaque'],
[3,2,'','📰 Write the camp-news segment and build its slides'],
[2,1,'','🎛️ Finish editing. Full run-through in the Playhouse with all the tech'],
[0,0,'Show day','🎬 Set up, final tech check, the show, thank-yous and the plaque']];
const fmt = d => d.toLocaleDateString(undefined, {weekday:'short', month:'short', day:'numeric'});
const rel = (a,b) => a===b ? `${a} day${a===1?'':'s'} before` : `${a}–${b} days before`;
const dateInputs = [$('#showdate'), $('#showdate2')];
function showDate(){ const v = store.get('tf-date'); if(!v) return null; const [y,m,d] = v.split('-').map(Number); return new Date(y, m-1, d); }
function drawDates(){
  const show = showDate();
  dateInputs.forEach(i => i.value = store.get('tf-date') || '');
  $('#calcnote').textContent = show ? `Dates counted back from ${fmt(show)}.` : 'No date yet. Showing days before the show.';
  $('#tl').innerHTML = TL.map(([a,b,l,t]) => {
    let when = l;
    if(!l){ when = rel(a,b); if(show){ const s=new Date(show); s.setDate(s.getDate()-a); const e=new Date(show); e.setDate(e.getDate()-b); when = a===b ? fmt(s) : `${fmt(s)} – ${fmt(e)}`; } }
    else if(l==='Show day' && show) when = fmt(show);
    return `<li class="${l?'key':''}"><span class="when">${esc(when)}</span><span>${esc(t)}</span></li>`;
  }).join('');
  // countdown
  const big = $('#cdBig'), sub = $('#cdSub'), next = $('#cdNext');
  if(!show){ big.textContent = '🗓️'; sub.textContent = 'Set the show date to start the countdown.'; next.hidden = true; return; }
  const today = new Date(); today.setHours(0,0,0,0);
  const days = Math.round((show - today) / 864e5);
  if(days > 0){ big.textContent = days; sub.textContent = `day${days===1?'':'s'} until Teens Fest (${fmt(show)})`; }
  else if(days === 0){ big.textContent = '🎬'; sub.textContent = "It's show day!"; }
  else { big.textContent = '🎉'; sub.textContent = `Teens Fest was ${fmt(show)}.`; }
  const step = days > 10 ? TL[0] : TL.slice(1).find(([a,b]) => days >= b && days <= a) || (days > 8 ? TL[1] : null);
  next.hidden = !step || days < 0;
  if(step) next.innerHTML = `<b>Now:</b> ${esc(step[3])} · <a href="#timeline">Timeline</a>`;
}
dateInputs.forEach(i => i.addEventListener('change', () => { store.set('tf-date', i.value); drawDates(); drawDeck(); }));

/* ---------- jobs, rundown, tech ---------- */
const JOBS = [['🎬 Production leads','Group heads','Run meetings, pick ideas, build the rundown, film and edit, coordinate tech'],
['🎤 Hosts','2–3 campers','Introduce each video live from the stage'],
['📰 News anchors','2 campers','Run the live camp-news segment'],
['✍️ Writers','All Teens, with counselors','Video ideas, sketches, host lines, news jokes'],
['🎭 Actors','Campers, plus staff cameos','Star in the videos and live sketches'],
['🪵 Plaque crew','2–4 campers good at woodworking or art','Design and build the plaque'],
['🙏 Thank-you speakers','2 campers','Present the plaque and thank everyone at the end'],
['🎛️ Tech','Group head + Playhouse staff','Video playback, mics, lights, music and slide cues'],
['🧢 Counselors','Teens counselors','Help write and film, and keep campers on task']];
$('#jobrows').innerHTML = JOBS.map(([a,b,c]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td><td class="m">${esc(c)}</td></tr>`).join('');

const RUN = [['🎵','Walk-in music while camp sits down','Music'],['🎭','Opening sketch','Live'],['👋','Hosts welcome the camp','Live'],['🎞️','Video block 1 (2–3 videos, hosts introduce each)','Videos'],['🎞️','Video block 2 (2–3 videos)','Videos'],['📰','Camp-news segment','Live + slides'],['🎞️','Last video block (save the best for last)','Videos'],['🪵','Thank-yous and the plaque','Live']];
$('#rundown').innerHTML = RUN.map(([e,s,t],i) => `<li><span class="n">${i+1}</span><span aria-hidden="true">${e}</span><span>${esc(s)}</span><span class="pill ${t.startsWith('Live')?'live':''}">${esc(t)}</span></li>`).join('');

const TECH = [['▶️','Videos: use VLC','Talk to Binny about how to use it. Load the videos in show order and play each one full screen.'],
['🎤','Handheld mics','The headset mics that go around the ear don\'t work well.'],
['🤫','Mic habits','Hold it close, face the audience. Mics can be live offstage, so no side conversations.'],
['🔊','God Mic','One offstage mic for the announcer voice.'],
['🖼️','Slides','News segment in a slideshow. One person backstage clicks along with the script.'],
['🎵','Music','One playlist in show order: walk-in, walk-on songs, ending song.'],
['💡','Lights','Go over cues with the Playhouse staff: house down, lights on hosts, dim for videos, blackout at the end.'],
['💻','Laptop','Plugged in, notifications off, a backup of every video on a second device or USB.'],
['🔉','Volume','Check every video in the Playhouse during the tech run. Some will be much louder.']];
$('#techitems').innerHTML = TECH.map(([e,h,p]) => `<div class="card"><span class="e">${e}</span><div><b>${esc(h)}</b><p>${esc(p)}</p></div></div>`).join('');

/* ---------- checklist ---------- */
const CHECKS = ['🎞️ Every video exported, named in show order and loaded into VLC','💾 Backup copy of all videos on a second device','📰 News slides finished, with every photo','🎵 Music playlist ready','🎤 Handheld mics charged and tested, plus the God Mic','💡 Light cues set with the Playhouse staff','📋 Printed rundown for the hosts, tech booth and backstage','🗒️ Hosts and anchors have their scripts or note cards','🪵 Plaque finished and backstage','🙏 Thank-you list double-checked','✅ Full run-through done in the Playhouse'];
let done = {}; try { done = JSON.parse(store.get('tf-checks') || '{}') || {}; } catch(e) { done = {}; }
const ul = $('#checks');
ul.innerHTML = CHECKS.map((t,i) => `<li><label><input type="checkbox" id="c${i}" ${done[i]?'checked':''}><span>${esc(t)}</span></label></li>`).join('');
function tally(){ const n = Object.values(done).filter(Boolean).length; $('#count').textContent = `${n} of ${CHECKS.length} done`; $('#meter').style.width = (n/CHECKS.length*100) + '%'; }
ul.addEventListener('change', e => { done[e.target.id.slice(1)] = e.target.checked; store.set('tf-checks', JSON.stringify(done)); tally(); });
$('#reset').addEventListener('click', () => { done = {}; store.set('tf-checks','{}'); ul.querySelectorAll('input').forEach(c => c.checked = false); tally(); });
tally();

/* ---------- kickoff slideshow ---------- */
function deckSlides(){
  const show = showDate();
  const today = new Date(); today.setHours(0,0,0,0);
  const days = show ? Math.round((show - today) / 864e5) : null;
  const dateLine = show ? `<b>${esc(fmt(show))}</b>${days > 0 ? ` · ${days} day${days===1?'':'s'} away` : ''}` : '<span class="fill">&nbsp;</span> (set the show date on the home page)';
  return [
    {e:'🎉', h:'Welcome to Teens summer!', body:'<p>Teens Fest kickoff. This is your summer to lead camp.</p>', say:'Get them hyped. This is their summer to lead camp.'},
    {e:'🎬', h:'Teens Fest: our tradition', body:'<ul><li>The Teens put on a one-hour comedy show for the whole camp</li><li>It replaced Cinocat, the 15s comedy show that ran for about 20 years</li><li>This year you carry it on and make it your own</li><li>Your show, your ideas, your plaque on the wall</li></ul>', say:'Explain what the show is and where it came from. Show a minute of last year\'s show if you can.'},
    {e:'🧩', h:'The breakdown', body:`<ul><li><b style="color:#fff">Run by campers.</b> You write it, act in it and host it.</li><li><b style="color:#fff">Keep it simple.</b> It comes together in under two weeks.</li><li><b style="color:#fff">Make it unique.</b> What will make our show different from last year?</li><li><b style="color:#fff">Mostly videos,</b> filmed and edited before the show.</li><li>🗓️ Show date: ${dateLine}</li></ul>`, say:'Ask them what would make this year\'s show different.'},
    {e:'😂', h:'What makes a show funny?', body:'<div class="grid"><div><b>🎯 Know your audience</b><span>The whole camp, youngest campers to staff.</span></div><div><b>🏕️ Make it relatable</b><span>Camp life, staff everyone knows, this summer.</span></div><div><b>⚡ Bring energy</b><span>Emotion and personality. Commit to the bit.</span></div><div><b>🔀 Mix old and new</b><span>Original ideas plus formats that already work.</span></div></div>', say:'Ask for examples of things that are funny at camp right now.'},
    {e:'🎟️', h:'What the show could include', body:'<div class="grid"><div><b>🎞️ Videos</b><span>Most of the show</span></div><div><b>🎭 Live skits</b><span>The opening and more</span></div><div><b>🎸 House band</b><span>Walk-on music, live</span></div><div><b>🙋 Audience participation</b><span>Get camp involved</span></div><div><b>📰 Camp news</b><span>A fake news desk</span></div><div><b>🪵 The plaque</b><span>Built by you, kept by camp</span></div></div>', say:'Let them add to this list.'},
    {e:'🗓️', h:'Schedule', body:'<div class="sched"><div><b>Day 1–2</b><span>Brainstorm</span></div><div><b>Day 3</b><span>Rundown + jobs</span></div><div><b>Day 3–5</b><span>Write scripts</span></div><div><b>Day 4–8</b><span>Film + edit</span></div><div><b>Last days</b><span>Rehearse</span></div><div><b>Show day</b><span>Teens Fest!</span></div></div><p>⚠️ No skipping activity periods. We work during free periods, rest hour and after dinner.</p>', say:'Point them to the idea board and reels on this site so they can keep adding ideas.'},
    {e:'💡', h:"Let's brainstorm", body:'<p>Every idea gets written down. No bad ideas yet.</p><p>📱 Add yours to the idea board on the Teens Fest site.</p>', say:'Write every idea down, on the board or on the idea board page. Don\'t judge any ideas yet.'}
  ];
}
let cur = 0;
const stage = $('#stage');
function drawDeck(){
  const S = deckSlides();
  stage.innerHTML = S.map((s,i) => `<div class="slide" ${i===cur?'':'hidden'} aria-label="Slide ${i+1} of ${S.length}"><span class="e" aria-hidden="true">${s.e}</span><h2>${esc(s.h)}</h2>${s.body}<span class="num">${i+1} / ${S.length}</span></div>`).join('');
  $('#slideCount').textContent = `${cur+1} / ${S.length}`;
  $('#prev').disabled = cur === 0; $('#next').disabled = cur === S.length-1;
  $('#sayNote').innerHTML = `<b>🗣️ What to say:</b> ${esc(S[cur].say)}`;
}
function go(n){ const max = deckSlides().length-1; cur = Math.max(0, Math.min(max, n)); drawDeck(); }
$('#prev').addEventListener('click', () => go(cur-1));
$('#next').addEventListener('click', () => go(cur+1));
stage.addEventListener('click', e => { if(document.fullscreenElement) go(cur + (e.clientX < innerWidth/3 ? -1 : 1)); });
addEventListener('keydown', e => {
  if($('[data-view="kickoff"]').hidden || /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
  if(['ArrowRight','PageDown',' '].includes(e.key)){ e.preventDefault(); go(cur+1); }
  if(['ArrowLeft','PageUp'].includes(e.key)){ e.preventDefault(); go(cur-1); }
});
$('#present').addEventListener('click', () => { stage.requestFullscreen?.().catch(()=>{}); stage.focus(); });

drawDates(); drawDeck(); route();
})();
