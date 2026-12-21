// Firebase setup shared by the staff site (index.html) and the camper board (board/index.html).
// This web config is public by design; the Firestore rules decide who can read and write.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

export const app = initializeApp({
  apiKey: 'AIzaSyAtkM_kltaA1GyEZV3-F6bWbzeoRUun9tI',
  authDomain: 'teens-fest-playbook.firebaseapp.com',
  projectId: 'teens-fest-playbook',
  storageBucket: 'teens-fest-playbook.firebasestorage.app',
  messagingSenderId: '967532109041',
  appId: '1:967532109041:web:437495b227080e2fe25d50'
});
export const db = getFirestore(app);

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const siteName = url => { try { const h = new URL(url).hostname.replace(/^www\./,''); return h.includes('tiktok') ? 'TikTok' : h.includes('instagram') ? 'Instagram' : h.includes('youtu') ? 'YouTube' : h; } catch(e) { return 'Link'; } };
export const ago = t => { if(!t) return 'just now'; const s = (Date.now() - t.toMillis())/1000; if(s < 60) return 'just now'; if(s < 3600) return `${Math.floor(s/60)}m ago`; if(s < 86400) return `${Math.floor(s/3600)}h ago`; return t.toDate().toLocaleDateString(undefined,{month:'short',day:'numeric'}); };
export const tm = i => i.created ? i.created.toMillis() : Date.now();

// A comment is a post whose url is "comment:<id of the post it's on>". It goes through the same approval.
export const parentOf = i => (i.url || '').startsWith('comment:') ? i.url.slice(8) : null;
export const score = i => (i.up||0) - (i.down||0);

/* ---------- reel links -> embeds ---------- */
export function embedFor(url){
  let u; try { u = new URL(url); } catch(e) { return null; }
  const h = u.hostname.replace(/^www\.|^m\./, '');
  let m;
  if(h.endsWith('instagram.com') && (m = u.pathname.match(/^\/(?:reels?|p|tv)\/([\w-]+)/))) return {src:`https://www.instagram.com/reel/${m[1]}/embed`, site:'Instagram'};
  if(h.endsWith('tiktok.com') && (m = u.pathname.match(/\/video\/(\d+)/))) return {src:`https://www.tiktok.com/player/v1/${m[1]}?rel=0`, site:'TikTok'};
  if(h === 'youtu.be' && (m = u.pathname.match(/^\/([\w-]{6,})/))) return {src:`https://www.youtube-nocookie.com/embed/${m[1]}?enablejsapi=1&playsinline=1`, site:'YouTube'};
  if(h.endsWith('youtube.com')){
    if((m = u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{6,})/))) return {src:`https://www.youtube-nocookie.com/embed/${m[1]}?enablejsapi=1&playsinline=1`, site:'YouTube'};
    if(u.searchParams.get('v')) return {src:`https://www.youtube-nocookie.com/embed/${encodeURIComponent(u.searchParams.get('v'))}?enablejsapi=1&playsinline=1`, site:'YouTube'};
  }
  return null;
}
