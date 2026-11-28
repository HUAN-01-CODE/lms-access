# Access+

Access+ is a school learning web app with built-in study tools. Teachers upload lesson files. Students read, make notes, drill flashcards, turn in work, and chat in one place. Zero AI APIs used—everything runs on fast math in the browser.

## What It Does

Full feature guide lives in [docs/FEATURES.md](docs/FEATURES.md).

- **3 Roles:** Admin sets up classes. Teacher posts lessons and grades work. Student reads, studies, and submits work.
- **No AI Hallucinations:** Notes and flashcards come straight from the uploaded file. Every note links back to its exact page.
- **Built-in Study Tools:** Auto key-point notes, flashcards, spaced-repetition review, 5 study games, search, print cheat sheet, Anki/Gizmo export, Pomodoro timer.
- **Live Class Tools:** Assignments with file uploads, grading, announcements, and live class chat.

## How the Code Is Organized

| Folder / File | Plain-English Job |
| --- | --- |
| `src/pages/LoginPage.jsx` | Sign in, sign up, and password reset screen. |
| `src/pages/admin/` | Admin screen to create/edit/delete rooms, enroll people, and change roles. |
| `src/pages/teacher/` | Teacher screen to upload/delete lessons, post Class Decks, grade work, post notices, and chat. |
| `src/pages/student/` | Student screens for enrolled rooms, lesson reader workspace, and turning in assignments. |
| `src/components/reader/` | Document reader with highlight-to-note, margin threads, focus mode, and paper/font controls. |
| `src/components/reviewer/` | Auto-note editor (1-click delete junk lines) and spaced-repetition card reviewer. |
| `src/components/cards/` | Deck manager, card editor, printable 2-column cheat sheet, Anki/Gizmo export. |
| `src/components/games/` | 5 study games: Multiple Choice, Speed Match, Active Recall, True/False, Weak Spots. |
| `src/components/assignments/` | Due-today alerts, student submission box, teacher grading sheet, private remarks. |
| `src/components/announcements/` | Campus-wide and room notices with pin and read tracking. |
| `src/components/chat/` | Live student-teacher room chat (`RoomChatTab.jsx`). |
| `src/components/common/` | App sidebar shell, account settings modal, color palette picker, Pomodoro timer, modals, tooltips. |
| `src/engine/` | Pure math/text brains: PDF/DOCX/PPTX parser, noise cleaner, TF-IDF note picker, regex card finder, FSRS memory scheduler, Levenshtein typo checker, FlexSearch page search. |
| `src/services/` | Supabase connection (`supabaseClient.js`) and all database/file calls (`dataService.js`). |
| `src/context/AppContext.jsx` | Central app state, login session, live Realtime sync, and local offline fallback. |
| `supabase/schema.sql` | Full database setup: 14 tables, strict security rules (RLS), triggers, indexes, 2 private file buckets. |
| `public/` | Cloudflare Pages routing (`_redirects`) and browser security headers (`_headers`). |

## Database & Security (Supabase)

Access+ uses **Supabase (PostgreSQL + Auth + Private Storage + Realtime)**.

- **14 Tables:** `profiles`, `rooms`, `room_members`, `modules`, `reviewers`, `decks`, `cards`, `card_progress`, `assignments`, `assignment_submissions`, `assignment_comments`, `announcements`, `announcement_reads`, `room_messages`.
- **2 Private File Buckets:** `modules` (PDF/DOCX/PPTX up to 25 MB) and `submissions` (student files up to 15 MB).
- **6 Live Realtime Tables:** `room_messages`, `announcements`, `modules`, `assignments`, `assignment_submissions`, `assignment_comments`.
- **Locked Down by Default:** Every table enforces Row-Level Security (RLS). New signups always start as `student`. Database triggers block students from editing their own grades or faking teacher/admin names.

## Setup & Commands

1. Copy `.env.example` to `.env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Leave `.env` blank to test offline in local preview mode.
2. Run `supabase/schema.sql` once in your Supabase SQL Editor.
3. Promote your first admin after signing up:
   ```sql
   update public.profiles set role = 'admin' where email = 'you@school.edu';
   ```

| Command | What It Does |
| --- | --- |
| `npm install` | Install packages. |
| `npm run dev` | Start local website for development. |
| `npm test` | Run all 17 study-engine unit tests. |
| `npm run build` | Build production files into `dist/` (ready for Cloudflare Pages). |
| `npm run preview` | Preview the built `dist/` folder locally. |
