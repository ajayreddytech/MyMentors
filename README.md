# My Mentors

**A personal learning hub: your mentor notes and saved Instagram lessons, in one installable app.**

## The problem

Mentor knowledge is scattered. Book notes sit in `.txt` files on your phone, and the best lessons live in Instagram posts and reels that are easy to lose in the feed.

## The solution

My Mentors is a dark-mode Progressive Web App that collects both in one place. Share a `.txt` note or an Instagram link straight from your phone's share sheet, then read or watch it whenever you want.

## Benefits

- **One library** for book notes and social learnings
- **Install like a native app** on phone, tablet and laptop, with no app store
- **Synced everywhere** through Google sign-in
- **Works offline**: cached on the device, synced when back online
- **Share-to-save** from Instagram and Files

## Scope

- Notes: upload `.txt` files, write notes, search, read with adjustable text size
- Feed: embedded Instagram posts, reels, carousels and IGTV, saved via share or paste; uploaded phone videos
- Accounts: Google sign-in; each user sees only their own data

## Tech stack

- Frontend: HTML, CSS, vanilla JavaScript (no build step)
- Backend: Firebase Authentication and Cloud Firestore
- Hosting: Vercel
- Offline and install: service worker and Web App Manifest

## Status

Version 1 is feature-complete for personal use. Possible next steps: note tagging, feed notes, and iOS sharing via a companion shortcut.
