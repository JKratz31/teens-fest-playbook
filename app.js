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

/* ---------- staff contact names (sent by staff.js after sign-in) ---------- */
let contacts = {};
function names(){ document.querySelectorAll('[data-n]').forEach(el => { if(contacts[el.dataset.n]) el.textContent = contacts[el.dataset.n]; }); }
document.addEventListener('tf:names', e => { contacts = e.detail || {}; names(); });

/* ---------- show date, countdown, timeline ---------- */
// [days before (start), days before (end), label, headline, bullets]. Bullets are trusted HTML.
// <span data-n="..."> is a generic word that staff.js swaps for a real contact name after sign-in,
// so staff names stay in the private database and out of this public file.
const TL = [
[null,null,'Before camp','💡 Fill up the idea board',['Teens, counselors, group heads and special events counselors all add ideas and reels.','Get a rough idea of what the show will include.','Talk to the video counselors about when they\'re free. Explain the show and try to get their help with around 4 videos.']],
[10,10,'1st day of camp','📽️ Kickoff slides',['Pin down exactly who is on the plaque and have them start brainstorming. Work with <span data-n="wood">the wood shop staff</span>.','Decide who hosts TNL and who introduces the skits and videos.']],
[9,8,'Day 2–3','👍 Pick the ideas',['Choose which ideas to do.','Have a rough layout of the show.']],
[7,3,'Day 3 until 2 days before','🎥 Film and edit all the videos',['Start with something easy to break the ice.','Special events counselors who used to be campers<span data-n="tnl"></span> work on the TNL script and slides.']],
[2,1,'2 days before','🎭 Practice and tech',['Practice any on-stage sketches.','Figure out the tech with Binny and the Playhouse.']],
[0,0,'Show day','🎬 Test and run through',['Test all the tech.','Do live run-throughs with the projector and slides.','Practice the speaking parts.']]];
const fmt = d => d.toLocaleDateString(undefined, {weekday:'short', month:'short', day:'numeric'});
const dateInputs = [$('#showdate'), $('#showdate2')];
function showDate(){ const v = store.get('tf-date'); if(!v) return null; const [y,m,d] = v.split('-').map(Number); return new Date(y, m-1, d); }
function drawDates(){
  const show = showDate();
  dateInputs.forEach(i => i.value = store.get('tf-date') || '');
  $('#calcnote').textContent = show ? `Counted back from ${fmt(show)}.` : 'Set the show date to see your deadlines.';
  const back = n => { const d = new Date(show); d.setDate(d.getDate()-n); return fmt(d); };
  $('#tl').innerHTML = TL.map(([a,b,l,h,list]) => {
    const date = !show ? '' : a === 0 ? back(0) : a === 2 ? back(2) : a === 7 ? `Done by ${back(2)}` : '';
    return `<li class="key"><span class="when">${esc(l)}${date ? `<small>${esc(date)}</small>` : ''}</span><div><b>${esc(h)}</b><ul>${list.map(x => `<li>${x}</li>`).join('')}</ul></div></li>`;
  }).join('');
  names();
  // countdown
  const big = $('#cdBig'), sub = $('#cdSub'), next = $('#cdNext');
  if(!show){ big.textContent = '🗓️'; sub.textContent = 'Set the show date to start the countdown.'; next.hidden = true; return; }
  const today = new Date(); today.setHours(0,0,0,0);
  const days = Math.round((show - today) / 864e5);
  if(days > 0){ big.textContent = days; sub.textContent = `day${days===1?'':'s'} until Teens Fest (${fmt(show)})`; }
  else if(days === 0){ big.textContent = '🎬'; sub.textContent = "It's show day!"; }
  else { big.textContent = '🎉'; sub.textContent = `Teens Fest was ${fmt(show)}.`; }
  const step = days > 10 ? TL[0] : TL.slice(1).find(([a,b]) => days >= b && days <= a);
  next.hidden = !step || days < 0;
  if(step) next.innerHTML = `<b>Now:</b> ${esc(step[3])} · <a href="#timeline">Timeline</a>`;
}
dateInputs.forEach(i => i.addEventListener('change', () => { store.set('tf-date', i.value); drawDates(); drawDeck(); }));

/* ---------- jobs, rundown, tech ---------- */
const JOBS = [['🎬 Production leads','Group heads or special events counselors','Lead the kickoff, pick ideas, lay out the show, run filming'],
['🪵 Plaque crew','Around 5 campers','Design and build the plaque with <span data-n="wood">the wood shop staff</span>'],
['🎭 Opening script','A few campers','Write the opening sketch and act it out live'],
['🎤 Video hosts','2 campers','Come on stage and introduce each set of videos'],
['📰 TNL anchors','2 campers','Host Teens Night Live'],
['✍️ TNL writers','Special events counselors who used to be campers<span data-n="tnl"></span>','Write the TNL script and make the slides'],
['🙏 Thank-you speakers','2 campers','Read the thank-yous when the plaque comes out'],
['🎛️ Tech','Group head + Playhouse staff','One person running slides on the projector, one in the booth on microphones and lights, one on the God Mic'],
['✂️ Editors','Whoever is good at editing, plus the video staff','Ask around to find your editors<span data-n="edit"></span>. Counselors usually know TikTok-style short videos, so work with the video staff on the longer ones']];
$('#jobrows').innerHTML = JOBS.map(([a,b,c]) => `<tr><td>${a}</td><td>${b}</td><td class="m">${c}</td></tr>`).join('');

const RUN = [['🎵','Walk-in music while camp sits down','Playlist'],['🎭','Opening sketch (ends with "Live from Camp Taconic… it\'s Teens Fest!")','Live'],['🎞️','Videos (two campers come on stage and introduce each set)','Videos'],['🎵','Music while the news desk sets up','Playlist'],['📰','Teens Night Live (TNL), hosted by two campers','Live + slides'],['🎞️','More videos, same two campers introduce them (save the best for last)','Videos'],['🪵','The plaque comes out to music, then two campers read the thank-yous','Live']];
$('#rundown').innerHTML = RUN.map(([e,s,t],i) => `<li><span class="n">${i+1}</span><span aria-hidden="true">${e}</span><span>${esc(s)}</span><span class="pill ${t.startsWith('Live')?'live':''}">${esc(t)}</span></li>`).join('');

// [emoji, heading, [bullets]] in groups. Bullets are trusted HTML.
const TECH = [
['🎞️ Videos',[
  ['💾','Download every video to the show computer',['Use the same computer you will use for the real show.','Don\'t play them from Google Drive. If the wifi drops, the show stops.']],
  ['▶️','Play them with VLC',['Ask Binny how to use VLC to put the videos in order.','Play the whole list once on the show computer to check it.']]]],
['🎤 Sound',[
  ['🎤','Use handheld mics',['Don\'t use the headsets. They don\'t work.']],
  ['🎵','Give the booth the playlist',['Send <a href="https://open.spotify.com/playlist/5TMMhce4hcDkNaIgDRy3Js" target="_blank" rel="noopener">the Spotify playlist</a> to the person running sound.','It plays at walk-in, while TNL sets up, and when the plaque comes out.']],
  ['🔊','God Mic',['One offstage mic for the announcer voice.']]]],
['📋 Rundown for the booth',[
  ['🖨️','Print a rundown for everyone in the booth',['Write on the paper exactly when they need to do something, and highlight it:','🎵 when to play music','🎤 when mics are used, and which ones','💡 when lights go on and off','<a href="#templates">See the rundown we used in 2026 →</a>']]]],
['📽️ Videos and TNL slides person',[
  ['👆','Practice the clicking',['Run TNL with the anchors so you know when to click each slide.','Practice switching between the videos and the slides.']],
  ['📽️','Practice the projector',['Practice turning it on and off before the show.']]]]];
$('#techitems').innerHTML = TECH.map(([g,cards]) => `<h3 class="mini">${g}</h3><div class="cards">${cards.map(([e,h,l]) => `<div class="card"><span class="e">${e}</span><div><b>${esc(h)}</b><ul class="tight">${l.map(x => `<li>${x}</li>`).join('')}</ul></div></div>`).join('')}</div>`).join('');

/* ---------- checklist ---------- */
const CHECKS = ['🎞️ Every video downloaded to the show computer and in order in VLC','📰 TNL slides finished','🎤 Handheld mics, God Mic, projector and slides tested','📋 Rundown printed for the booth, with music, mic and light cues written in and highlighted','🪵 Plaque finished and backstage','🙏 Thank-you list double-checked','✅ Full run-through done in the Playhouse','📽️ Slide clicking and turning the projector on and off practiced','🎵 Spotify playlist sent to the person running sound'];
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
    {e:'🎉', h:'Welcome to Teens summer!', logo:1, body:'<p>Teens Fest kickoff. This is your summer to lead camp.</p>', say:'Get them hyped. This is their summer to lead camp.'},
    {e:'🎬', h:'Teens Fest: our tradition', body:'<ul><li>The Teens put on a one-hour comedy show for the whole camp</li><li>It replaced Cinocat, the 15s comedy show that ran for about 20 years</li><li>This year you carry it on and make it your own</li><li>Your show, your ideas, your plaque on the wall</li></ul>', say:'Explain what the show is and where it came from. Show a minute of last year\'s show if you can.'},
    {e:'🧩', h:'The breakdown', body:`<ul><li><b style="color:#fff">Run by campers.</b> You write it, act in it and host it.</li><li><b style="color:#fff">Keep it simple.</b> It comes together in under two weeks.</li><li><b style="color:#fff">Make it unique.</b> What will make our show different from last year?</li><li><b style="color:#fff">Mostly videos,</b> filmed and edited before the show.</li><li>🗓️ Show date: ${dateLine}</li></ul>`, say:'Ask them what would make this year\'s show different.'},
    {e:'😂', h:'What makes a show good and funny?', body:'<div class="grid"><div><b>🎯 Know your audience</b><span>Make videos every age group can enjoy: younger kids, older kids, international staff and senior staff.</span></div><div><b>🏕️ Make it relatable</b><span>Camp life, staff everyone knows, this summer.</span></div><div><b>⚡ Bring energy</b><span>When you\'re acting, in videos or on stage. Commit to the bit.</span></div><div><b>🔀 Mix old and new</b><span>For the kinds of videos you make: new ideas plus formats that already work.</span></div></div>', say:'Go through each age group and ask: what would make them laugh? A joke only 15s get will lose most of the room.'},
    {e:'🎟️', h:'What the show could include', body:'<div class="grid"><div><b>🎞️ Videos</b><span>Most of the show</span></div><div><b>🎭 Live skits</b><span>The opening and more</span></div><div><b>🎸 House band</b><span>Walk-on music, live</span></div><div><b>🙋 Audience participation</b><span>Get camp involved</span></div><div><b>📰 Teens Night Live</b><span>A fake news desk</span></div><div><b>🪵 The plaque</b><span>Built by you, kept by camp</span></div></div><p><b style="color:#fff">If you have a cool idea, we can make it happen.</b></p>', say:'Let them add to this list.'},
    {e:'🙌', h:'Committees', body:'<div class="grid"><div><b>🪵 Plaque</b><span>Around 5 people</span></div><div><b>🎭 Opening script</b><span>Write it, then act it out</span></div><div><b>📰 TNL</b><span>Who wants to host?</span></div><div><b>🎤 Video hosts</b><span>Introduce the videos on stage</span></div><div><b>🙏 Thank-yous</b><span>Two speakers at the end</span></div><div><b>🎛️ Tech + editing</b><span>Who is good at it?</span></div></div><p><b style="color:#fff">Got a video idea?</b> Write the script → ask friends for feedback → take it to whoever is leading Teens Fest → film it in a free period.</p>', say:'Get names for each one before they leave. Committees are hard to keep going, so for videos, push the four steps at the bottom instead.'},
    {e:'🗓️', h:'Schedule', body:'<div class="sched"><div><b>Day 1</b><span>Kickoff + jobs</span></div><div><b>Day 2–3</b><span>Pick ideas</span></div><div><b>Day 3 on</b><span>Film + edit</span></div><div><b>Same time</b><span>TNL + plaque</span></div><div><b>2 days before</b><span>Rehearse + tech</span></div><div><b>Show day</b><span>Teens Fest!</span></div></div><p>⚠️ No skipping activity periods. We work during free periods, rest hour and after dinner.</p>', say:'Point them to the idea board and reels on this site so they can keep adding ideas.'},
    {e:'💡', h:"Let's brainstorm", body:'<p>Every idea gets written down. No bad ideas yet.</p><p>📱 Add yours to the idea board on the Teens Fest site.</p>', say:'Write every idea down, on the board or on the idea board page. Don\'t judge any ideas yet.'}
  ];
}
let cur = 0;
const stage = $('#stage');
function drawDeck(){
  const S = deckSlides();
  stage.innerHTML = S.map((s,i) => `<div class="slide" ${i===cur?'':'hidden'} aria-label="Slide ${i+1} of ${S.length}">${s.logo ? '<img class="slidelogo" src="images/logo.svg" alt="">' : `<span class="e" aria-hidden="true">${s.e}</span>`}<h2>${esc(s.h)}</h2>${s.body}<span class="num">${i+1} / ${S.length}</span></div>`).join('');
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
