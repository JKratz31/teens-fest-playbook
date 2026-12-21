# Teens Fest Playbook

Two sites, both on GitHub Pages from `main`:

- **Staff site** (`index.html`): https://jkratz31.github.io/teens-fest-playbook/
  Opens with a shared staff password (checked by the Firestore rules).
  Has the guide, the 2026 show (scripts, rundown, slides, playlist), and approving posts.
- **Camper board** (`board/`): https://jkratz31.github.io/teens-fest-playbook/board/
  Two tabs: Post (type an idea or paste a link) and Scroll & vote. Campers need the camp code. Every post waits for staff approval.

## How it's built
- `app.js`: page switching, countdown, timeline, lists, checklist, kickoff slideshow.
- `fb.js`: Firebase setup shared by both sites.
- `board.js`: the idea board and reels feed.
- `staff.js`: password gate, approvals, the 2026 page.
- `images/logo.svg`, `images/favicon.svg`: drawn from the 2026 plaque.
- Data lives in Firebase project `teens-fest-playbook` (Firestore). The 2026 scripts and the camp
  code are stored in Firestore (`private/*`), readable only by signed-in staff, so real names never
  go into this public repo. The Firestore rules are set in the Firebase console.
- `templates/`: the kickoff slides. `files/` has the 2026 rundown and thank-yous. The other 2026 files are in the private database.
