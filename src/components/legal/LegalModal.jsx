import { useEffect, useState } from 'react';
import { Modal } from '../common/Modal';

const TERMS_SECTIONS = [
  {
    heading: '1. Workspace Roles & Room Access',
    body: 'Access+ assigns each account an Admin, Teacher, or Student role. Course rooms, modules, and assignments are restricted to enrolled members.',
  },
  {
    heading: '2. Course Modules & Academic Integrity',
    body: 'Teachers are responsible for distributing authorized PDF, DOCX, and PPTX study materials. Students must submit original coursework and honor institutional academic integrity policies.',
  },
  {
    heading: '3. Study Tools & Source Verification',
    body: 'Study reviewers, flashcard extraction, spaced repetition, and recall drills operate directly on your uploaded course materials. Always verify study notes against the cited source page.',
  },
  {
    heading: '4. Acceptable Use & Upload Limits',
    body: 'Module uploads are restricted to verified .pdf, .docx, and .pptx files up to 25 MB. Assignment attachments are capped at 15 MB. Automated abuse or security bypass is prohibited.',
  },
];

const PRIVACY_SECTIONS = [
  {
    heading: '1. Account & Coursework Records',
    body: 'Access+ stores your name, email, role, room memberships, flashcards, study progress, and assignment submissions to operate your learning workspace.',
  },
  {
    heading: '2. Document Handling & Privacy',
    body: 'Uploaded PDF, DOCX, and PPTX course materials stay within your enrolled workspace and are never shared with third-party data brokers.',
  },
  {
    heading: '3. Local Preferences & Storage',
    body: 'Display settings (font size, line spacing, paper tint), workspace color palette, Pomodoro timer state, and sign-in protection counters are saved in browser storage for convenience.',
  },
  {
    heading: '4. Data Retention & Access Control',
    body: 'Role-based access controls limit room content to enrolled members and keep personal flashcards and review progress private to your account. Contact your administrator to update enrollments or records.',
  },
];

export function LegalModal({ open, onClose, initialTab = 'terms' }) {
  const [tab, setTab] = useState(initialTab);

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  const sections = tab === 'terms' ? TERMS_SECTIONS : PRIVACY_SECTIONS;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={tab === 'terms' ? 'Terms of Use' : 'Privacy & Data Policy'}
      subtitle="Effective November 2026 · Access+ Academic Workspace"
    >
      <div className="space-y-4">
        <div className="ap-tabs w-full" role="tablist" aria-label="Legal documents">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'terms'}
            onClick={() => setTab('terms')}
            className="ap-tab flex-1 text-center"
          >
            Terms of Use
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'privacy'}
            onClick={() => setTab('privacy')}
            className="ap-tab flex-1 text-center"
          >
            Privacy &amp; Data Policy
          </button>
        </div>

        <div className="space-y-3.5 text-[0.88rem] leading-relaxed text-[var(--ink)]">
          {sections.map((sec) => (
            <section key={sec.heading} className="rounded-[9px] border border-[var(--rule)] bg-[#FAFBFD] px-3.5 py-3">
              <h3 className="text-[0.9rem] font-semibold text-[var(--ink)]">{sec.heading}</h3>
              <p className="mt-1 text-[0.84rem] text-[var(--mute)]">{sec.body}</p>
            </section>
          ))}
        </div>

        <div className="flex justify-end border-t border-[var(--rule)] pt-3">
          <button type="button" onClick={onClose} className="ap-btn">
            Close
          </button>
        </div>
      </div>
    </Modal>
  );
}
