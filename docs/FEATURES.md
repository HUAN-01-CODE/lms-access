# Access+ Features (Plain-English Guide)

What each person can do in Access+. No jargon, no fluff.

---

## 1. Accounts & Security

- **Sign up & Sign in:** Email and password login powered by Supabase Auth. New accounts always start as **Student** so nobody can sneak into Admin.
- **Password Reset:** Click "Forgot password?" on `/login` to get a reset email and set a new password.
- **Account Settings:** Click your initials circle in the left bar to change your display name or password anytime.
- **Role Guard:** Students cannot edit grades, delete other people's work, or open rooms they are not enrolled in. Database rules enforce this even outside the website.
- **Workspace Colors:** Pick a preset theme or custom primary color from the palette button. Contrast stays readable automatically.

---

## 2. Admin (`/admin`)

- **Rooms:** Create, edit, or delete course rooms (example: `CS 301 — Operating Systems`).
- **Enrollments:** Add or remove teachers and students per room with a confirmation prompt.
- **User Roles:** View all registered users and promote anyone to `Student`, `Teacher`, or `Admin`.
- **Announcements:** Post, pin, or delete campus-wide or room-specific notices.

---

## 3. Teacher (`/teacher`)

- **Upload Lessons:** Upload `.pdf`, `.docx`, or `.pptx` files (up to 25 MB), or paste plain text notes. Delete wrong uploads anytime.
- **Official Class Deck:** Click one button to pull key terms from a lesson into an official flashcard deck for the whole class.
- **Assignments & Grading:** Create, edit, or delete assignments with due dates and custom or numeric score scales (example: `100`, `A+`, `1.25`). View student files, record grades/remarks, and reply in private student-teacher comment threads.
- **Announcements & Live Chat:** Post room notices and chat live with students in each room.

---

## 4. Student (`/student`)

- **Unified Lesson Reader:** Read PDF, Word, and PowerPoint lessons in one clean white paper layout.
  - **Reading Comfort:** Switch font size, line spacing, font style, focus mode, and 4 paper colors (White, Sepia, Sage, Night).
  - **Fast Search (`Ctrl+K`):** Search any word in the lesson and jump straight to its page.
- **1-Click Reviewer Notes:** Click **Generate reviewer** to pull top key sentences (TF-IDF math) and a glossary table from the lesson. Delete any line you do not want in 1 click (`×`).
- **Highlight-to-Save:** Select any text while reading to add it straight to your **Reviewer** or **Flashcard Deck** with a link back to that page.
- **Flashcards & Memory Scheduler (FSRS):** Rate cards (`Again`, `Hard`, `Good`, `Easy`). Access+ schedules each card right before you forget it.
- **Export & Print:** Export decks to **Anki** or **Gizmo**, or print a clean 2-column cheat sheet.
- **5 Study Games:**
  - **Smart Review:** Scheduled FSRS flashcards.
  - **Multiple Choice:** Auto-built 4-choice quiz from your deck.
  - **Speed Match:** Pair terms and definitions fast.
  - **Active Recall (Blurt):** Type answers from memory; allows small spelling typos (Levenshtein check).
  - **True / False & Weak Spots:** Quick drill and cram mode for hardest cards. Wrong answers show a **"Check Page X"** button to jump straight back to the lesson.
- **Assignments, Notices & Live Chat:** See due-today reminders, attach files or links, track grades, read pinned notices, and chat live with your teacher and classmates.
- **Pomodoro Timer:** Built-in 25-minute focus / 5-minute break timer pinned at the top bar.
