import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Eye,
  EyeOff,
  GraduationCap,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AUTH_LIMIT, checkRateLimit, scorePasswordStrength } from '../engine/rateLimiter';
import { LegalModal } from '../components/legal/LegalModal';
import { BrandLogo } from '../components/common/BrandLogo';

const ROLES = [
  {
    id: 'student',
    label: 'Student',
    desc: 'Read modules, prune reviewers, drill flashcards.',
    icon: GraduationCap,
  },
  {
    id: 'teacher',
    label: 'Teacher',
    desc: 'Upload PDF, DOCX, or PPTX modules & Class Decks.',
    icon: BookOpen,
  },
  {
    id: 'admin',
    label: 'Admin',
    desc: 'Create course rooms and manage member access.',
    icon: ShieldCheck,
  },
];

export function LoginPage() {
  const {
    user,
    authLoading,
    signIn,
    signUp,
    enterPreviewRole,
    requestPasswordReset,
    completePasswordReset,
    passwordRecovery,
    isSupabaseConfigured,
  } = useApp();
  const navigate = useNavigate();

  const [tab, setTab] = useState('signin'); // 'signin' | 'signup'
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [role, setRole] = useState('student');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [resetNotice, setResetNotice] = useState('');
  const [touched, setTouched] = useState({});
  const [agreedTerms, setAgreedTerms] = useState(false);
  const [legalModal, setLegalModal] = useState({ open: false, tab: 'terms' });
  const [lockoutSec, setLockoutSec] = useState(
    () => checkRateLimit('auth:global', AUTH_LIMIT).retryAfterSec
  );

  useEffect(() => {
    if (lockoutSec <= 0) return;
    const id = setInterval(() => {
      setLockoutSec((s) => (s <= 1 ? 0 : s - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [lockoutSec]);

  function markTouched(name) {
    setTouched((prev) => ({ ...prev, [name]: true }));
  }

  function switchTab(next) {
    setTab(next);
    setError('');
    setResetNotice('');
    setTouched({});
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setResetNotice('');

    const form = e.currentTarget;
    if (!form.checkValidity() || (tab === 'signup' && !agreedTerms)) {
      setTouched({ name: true, email: true, password: true, terms: true });
      const firstInvalid = form.querySelector(':invalid');
      firstInvalid?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const res =
        tab === 'signin'
          ? await signIn({ email, password })
          : await signUp({ fullName, email, password, role });

      if (res.error) {
        setError(res.error);
        if (res.retryAfterSec) setLockoutSec(res.retryAfterSec);
        return;
      }
      if (res.notice) {
        setResetNotice(res.notice);
        setPassword('');
        setTab('signin');
        return;
      }
      navigate(`/${res.user.role}`, { replace: true });
    } finally {
      setSubmitting(false);
    }
  }

  function handleQuickPreview(previewRole) {
    const account = enterPreviewRole(previewRole);
    if (account) {
      navigate(`/${account.role}`, { replace: true });
    }
  }

  async function handleForgotPassword() {
    setError('');
    setResetNotice('');
    const res = await requestPasswordReset(email);
    if (res?.error) {
      setError(res.error);
    } else if (res?.notice) {
      setResetNotice(res.notice);
    }
  }

  async function handlePasswordRecoverySubmit(e) {
    e.preventDefault();
    setError('');
    setResetNotice('');
    setSubmitting(true);
    try {
      const res = await completePasswordReset(newPassword);
      if (res?.error) {
        setError(res.error);
        return;
      }
      setNewPassword('');
      setResetNotice('Password updated! You are signed in.');
      if (user?.role) {
        navigate(`/${user.role}`, { replace: true });
      }
    } finally {
      setSubmitting(false);
    }
  }

  const emailInvalid = Boolean(touched.email && (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)));
  const nameInvalid = Boolean(tab === 'signup' && touched.name && fullName.trim().length < 2);
  const passInvalid = Boolean(
    touched.password && (tab === 'signup' ? password.length < 8 : password.length < 1)
  );
  const termsInvalid = Boolean(tab === 'signup' && touched.terms && !agreedTerms);
  const pwStrength = scorePasswordStrength(password);

  if (!authLoading && user && !passwordRecovery) {
    return <Navigate to={`/${user.role}`} replace />;
  }

  return (
    <div className="grid min-h-screen grid-cols-1 lg:grid-cols-[minmax(380px,45%)_1fr]">
      {/* Right on desktop / Top on mobile — Auth form sits first in mobile viewport so keyboards never hide Sign In */}
      <main className="order-1 flex flex-col justify-center bg-[var(--ground)] px-5 py-8 sm:px-10 lg:order-2 lg:px-14">
        {/* Compact brand bar on mobile/tablet */}
        <div className="mx-auto mb-6 flex w-full max-w-[440px] items-center justify-between lg:hidden">
          <BrandLogo size="md" />
          <span className="num text-[var(--mute)]">Learning Workspace</span>
        </div>

        <div className="ap-sheet mx-auto w-full max-w-[440px] rounded-[10px] p-6 sm:p-8">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-[1.35rem] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                {tab === 'signin' ? 'Sign in to Access+' : 'Create your account'}
              </h1>
              <p className="mt-1 text-[0.88rem] text-[var(--mute)]">
                {tab === 'signin'
                  ? 'Return to your rooms, reviewers, and scheduled decks.'
                  : 'Join your course rooms with a single workspace account.'}
              </p>
            </div>
          </div>

          {!passwordRecovery && (
            <div className="ap-tabs mb-6 w-full" role="tablist" aria-label="Authentication mode">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'signin'}
                onClick={() => switchTab('signin')}
                className="ap-tab flex-1 text-center"
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'signup'}
                onClick={() => switchTab('signup')}
                className="ap-tab flex-1 text-center"
              >
                Create account
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-[9px] bg-[var(--miss-soft)] px-3.5 py-2.5 text-[0.85rem] text-[#8E2514]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--miss)]" />
              <span>{error}</span>
            </div>
          )}

          {resetNotice && (
            <div
              role="status"
              className="mb-5 rounded-[9px] bg-[var(--deck-soft)] px-3.5 py-2.5 text-[0.84rem] text-[#175939]"
            >
              {resetNotice}
            </div>
          )}

          {passwordRecovery ? (
            <form
              onSubmit={handlePasswordRecoverySubmit}
              className="space-y-3 rounded-[9px] border border-[var(--navy)]/25 bg-[#F2F5FA] p-4"
            >
              <div>
                <p className="text-[0.9rem] font-semibold text-[var(--ink)]">Set a new password</p>
                <p className="text-[0.8rem] text-[var(--mute)]">
                  Enter a new password (at least 8 characters) to complete recovery.
                </p>
              </div>
              <input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password"
                className="ap-input"
              />
              <button type="submit" disabled={submitting} className="ap-btn w-full py-2 text-[0.88rem]">
                {submitting ? 'Updating…' : 'Save new password'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {tab === 'signup' && (
              <div className="ap-field">
                <label
                  htmlFor="signup-name"
                  className="mb-1 block text-[0.86rem] font-medium text-[var(--ink)]"
                >
                  Full name
                </label>
                <input
                  id="signup-name"
                  name="full-name"
                  type="text"
                  autoComplete="name"
                  enterKeyHint="next"
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  onBlur={() => markTouched('name')}
                  aria-invalid={nameInvalid ? 'true' : 'false'}
                  aria-describedby={nameInvalid ? 'signup-name-error' : undefined}
                  placeholder="Maya Santos"
                  className={`ap-input ${nameInvalid ? 'user-invalid-fallback' : ''}`}
                />
                <div id="signup-name-error" className="ap-field-error">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Enter your full name (at least 2 characters).</span>
                </div>
              </div>
            )}

            <div className="ap-field">
              <div className="mb-1 flex items-baseline justify-between gap-2">
                <label
                  htmlFor="auth-email"
                  className="text-[0.86rem] font-medium text-[var(--ink)]"
                >
                  Email address
                </label>
                <span id="auth-email-hint" className="text-[0.78rem] text-[var(--mute)]">
                  name@campus.edu
                </span>
              </div>
              <input
                id="auth-email"
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                enterKeyHint="next"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={() => markTouched('email')}
                aria-invalid={emailInvalid ? 'true' : 'false'}
                aria-describedby={
                  emailInvalid ? 'auth-email-hint auth-email-error' : 'auth-email-hint'
                }
                placeholder="maya.santos@campus.edu"
                className={`ap-input ${emailInvalid ? 'user-invalid-fallback' : ''}`}
              />
              <div id="auth-email-error" className="ap-field-error">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Enter a valid email address such as name@campus.edu.</span>
              </div>
            </div>

            {tab === 'signup' && !isSupabaseConfigured && (
              <fieldset className="space-y-1.5">
                <legend className="text-[0.86rem] font-medium text-[var(--ink)]">
                  Workspace role
                </legend>
                <div className="grid grid-cols-3 gap-2">
                  {ROLES.map((item) => {
                    const Icon = item.icon;
                    const selected = role === item.id;
                    return (
                      <label
                        key={item.id}
                        className={`flex cursor-pointer flex-col items-center gap-1 rounded-[9px] border px-2.5 py-2.5 text-center transition-colors ${
                          selected
                            ? 'border-[var(--navy)] bg-[#F2F5FA] text-[var(--navy)]'
                            : 'border-[var(--rule)] bg-white text-[var(--mute)] hover:border-[#B5C0D2] hover:text-[var(--ink)]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="role"
                          value={item.id}
                          checked={selected}
                          onChange={() => setRole(item.id)}
                          className="sr-only"
                        />
                        <Icon className="h-4 w-4" strokeWidth={1.8} />
                        <span className="text-[0.84rem] font-semibold">{item.label}</span>
                      </label>
                    );
                  })}
                </div>
                <p className="text-[0.8rem] text-[var(--mute)]">
                  {ROLES.find((r) => r.id === role)?.desc}
                </p>
              </fieldset>
            )}

            {tab === 'signup' && isSupabaseConfigured && (
              <p className="rounded-[9px] border border-[var(--rule)] bg-[#F8FAFC] px-3 py-2 text-[0.8rem] text-[var(--mute)]">
                New accounts start with <strong className="text-[var(--ink)]">Student</strong> access. An administrator can assign Teacher or Admin roles after sign-up.
              </p>
            )}

            <div className="ap-field">
              <div className="mb-1 flex items-baseline justify-between gap-2">
                <label
                  htmlFor="auth-password"
                  className="text-[0.86rem] font-medium text-[var(--ink)]"
                >
                  Password
                </label>
                {tab === 'signin' ? (
                  <button
                    type="button"
                    onClick={handleForgotPassword}
                    className="text-[0.8rem] font-medium text-[var(--navy)] underline-offset-2 hover:underline"
                  >
                    Forgot password?
                  </button>
                ) : (
                  <span id="auth-pass-hint" className="text-[0.78rem] text-[var(--mute)]">
                    At least 8 characters
                  </span>
                )}
              </div>

              <div className="relative">
                <input
                  id="auth-password"
                  name={tab === 'signin' ? 'password' : 'new-password'}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={tab === 'signin' ? 'current-password' : 'new-password'}
                  enterKeyHint="done"
                  required
                  minLength={tab === 'signup' ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onBlur={() => markTouched('password')}
                  aria-invalid={passInvalid ? 'true' : 'false'}
                  aria-describedby={
                    [
                      tab === 'signup' ? 'auth-pass-hint' : '',
                      passInvalid ? 'auth-pass-error' : '',
                    ]
                      .filter(Boolean)
                      .join(' ') || undefined
                  }
                  placeholder={tab === 'signin' ? 'Enter your password' : 'Create a password'}
                  className={`ap-input pr-11 ${passInvalid ? 'user-invalid-fallback' : ''}`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-md text-[var(--mute)] transition-colors hover:bg-[var(--ground)] hover:text-[var(--ink)]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>

              <div id="auth-pass-error" className="ap-field-error">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {tab === 'signup'
                    ? 'Password must be at least 8 characters.'
                    : 'Enter your password to sign in.'}
                </span>
              </div>

              {tab === 'signup' && password.length > 0 && (
                <div className="mt-2 space-y-1">
                  <div className="grid grid-cols-3 gap-1.5" aria-hidden="true">
                    {[1, 2, 3].map((step) => (
                      <div
                        key={step}
                        className="h-1 rounded-full transition-colors"
                        style={{
                          backgroundColor:
                            pwStrength.score >= step
                              ? pwStrength.score === 1
                                ? 'var(--miss)'
                                : pwStrength.score === 2
                                ? 'var(--hl-stroke)'
                                : 'var(--ok)'
                              : 'var(--ground-2)',
                        }}
                      />
                    ))}
                  </div>
                  <p className="text-[0.76rem] text-[var(--mute)]">
                    Password strength: <span className="font-medium text-[var(--ink)]">{pwStrength.label}</span>
                  </p>
                </div>
              )}
            </div>

            {tab === 'signup' && (
              <div className="ap-field">
                <label className="flex cursor-pointer items-start gap-2.5 text-[0.83rem] leading-snug text-[var(--mute)]">
                  <input
                    type="checkbox"
                    required
                    checked={agreedTerms}
                    onChange={(e) => {
                      setAgreedTerms(e.target.checked);
                      markTouched('terms');
                    }}
                    className={`mt-0.5 h-4 w-4 shrink-0 accent-[var(--navy)] ${
                      termsInvalid ? 'user-invalid-fallback' : ''
                    }`}
                  />
                  <span>
                    I agree to the{' '}
                    <button
                      type="button"
                      onClick={() => setLegalModal({ open: true, tab: 'terms' })}
                      className="font-medium text-[var(--navy)] underline underline-offset-2"
                    >
                      Terms of Use
                    </button>{' '}
                    and{' '}
                    <button
                      type="button"
                      onClick={() => setLegalModal({ open: true, tab: 'privacy' })}
                      className="font-medium text-[var(--navy)] underline underline-offset-2"
                    >
                      Privacy Policy
                    </button>
                    .
                  </span>
                </label>
                {termsInvalid && (
                  <div className="mt-1.5 flex items-center gap-1.5 text-[0.82rem] text-[var(--miss)]">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Accept the Terms of Use and Privacy Policy to create an account.</span>
                  </div>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || lockoutSec > 0}
              className="ap-btn mt-2 w-full py-2.5 text-[0.94rem]"
            >
              <span>
                {lockoutSec > 0
                  ? `Locked for ${lockoutSec}s`
                  : submitting
                  ? 'Working…'
                  : tab === 'signin'
                  ? 'Sign in'
                  : 'Create account'}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
          )}

          {/* Instant role preview (only shown in local preview mode when Supabase isn't configured) */}
          <div className="mt-6 border-t border-[var(--rule)] pt-5">
            {!isSupabaseConfigured && (
              <>
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="text-[0.82rem] font-medium text-[var(--ink)]">
                    Quick demo sign-in
                  </span>
                  <span className="num text-[0.72rem] text-[var(--mute)]">
                    Role access
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { role: 'student', label: 'Student', sub: 'Maya S.' },
                    { role: 'teacher', label: 'Teacher', sub: 'Prof. Dizon' },
                    { role: 'admin', label: 'Admin', sub: 'Elena C.' },
                  ].map((demo) => (
                    <button
                      key={demo.role}
                      type="button"
                      onClick={() => handleQuickPreview(demo.role)}
                      className="flex flex-col items-start rounded-[9px] border border-[var(--rule)] bg-[#F8FAFC] px-3 py-2 text-left transition-colors hover:border-[var(--navy)] hover:bg-white"
                    >
                      <span className="flex items-center gap-1 text-[0.82rem] font-semibold text-[var(--ink)]">
                        <UserCheck className="h-3.5 w-3.5 text-[var(--navy)]" />
                        {demo.label}
                      </span>
                      <span className="text-[0.74rem] text-[var(--mute)]">{demo.sub}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
            <div className={`${!isSupabaseConfigured ? 'mt-4' : ''} flex items-center justify-center gap-4 text-[0.78rem] text-[var(--mute)]`}>
              <button
                type="button"
                onClick={() => setLegalModal({ open: true, tab: 'terms' })}
                className="hover:text-[var(--navy)] hover:underline"
              >
                Terms of Use
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setLegalModal({ open: true, tab: 'privacy' })}
                className="hover:text-[var(--navy)] hover:underline"
              >
                Privacy Policy
              </button>
            </div>
          </div>
        </div>
      </main>

      {/* Left committed navy specimen panel (desktop) */}
      <aside className="order-2 hidden flex-col justify-between bg-[var(--navy)] p-10 text-white lg:order-1 lg:flex xl:p-12">
        <div className="flex items-center justify-between">
          <BrandLogo onDark size="lg" />
          <span className="num text-[var(--navy-ink)]">Academic Workspace</span>
        </div>

        {/* Real b-margin specimen proving the system at a glance */}
        <div className="my-auto py-8">
          <h2 className="max-w-[18ch] text-[1.95rem] font-semibold leading-[1.18] tracking-[-0.025em] text-white">
            Every study note stays threaded to its source page.
          </h2>
          <p className="mt-3 max-w-[42ch] text-[0.95rem] leading-relaxed text-[#C6D4EB]">
            Read uploaded PDF, DOCX, and PPTX modules, build focused study reviewers, organize
            flashcards, and practice for exams in one workspace.
          </p>

          {/* Miniature authentic b-margin paper + SVG thread + margin note */}
          <div className="mt-8 grid grid-cols-[1fr_28px_172px] items-center">
            <div className="rounded-[4px] bg-white p-5 text-[var(--ink)] shadow-[0_14px_34px_rgba(6,12,26,0.34)]">
              <div className="mb-2 flex items-center justify-between text-[0.7rem] text-[var(--mute)]">
                <span className="font-semibold text-[var(--navy)]">CS 301 · CPU Scheduling</span>
                <span className="num">p. 7 of 24</span>
              </div>
              <p className="font-serif-doc text-[0.86rem] leading-[1.68]">
                The simplest scheduler is{' '}
                <span className="ap-dk">first-come, first-served (FCFS)</span>.{' '}
                <span className="ap-hl">Average waiting time under FCFS is often quite long</span>{' '}
                when short bursts queue behind one long process.
              </p>
            </div>

            {/* Thread connectors spanning the exact gap between sheet and margin */}
            <svg
              aria-hidden="true"
              className="pointer-events-none h-[144px] w-full overflow-visible"
              viewBox="0 0 28 144"
              preserveAspectRatio="none"
            >
              <path
                d="M 0 54 C 12 54, 14 34, 26 34"
                fill="none"
                stroke="#3FBF85"
                strokeWidth="1.6"
              />
              <circle cx="26" cy="34" r="3" fill="#3FBF85" />
              <path
                d="M 0 92 C 12 92, 14 108, 26 108"
                fill="none"
                stroke="#FFE45C"
                strokeWidth="1.6"
              />
              <circle cx="26" cy="108" r="3" fill="#FFE45C" />
            </svg>

            <div className="space-y-2.5">
              <div className="rounded-[10px] bg-white px-3 py-2.5 text-[0.76rem] text-[var(--ink)] shadow-[0_8px_20px_rgba(6,12,26,0.28)]">
                <div className="mb-1 flex items-center gap-1.5 text-[0.68rem] text-[var(--mute)]">
                  <span className="inline-block h-2 w-2 rounded-[2px] bg-[var(--deck)]" />
                  Card · FCFS
                </div>
                First process requesting CPU gets it via FIFO queue.
              </div>
              <div className="rounded-[10px] bg-white px-3 py-2.5 text-[0.76rem] text-[var(--ink)] shadow-[0_8px_20px_rgba(6,12,26,0.28)]">
                <div className="mb-1 flex items-center gap-1.5 text-[0.68rem] text-[var(--mute)]">
                  <span className="inline-block h-2 w-2 rounded-[2px] bg-[var(--hl)]" />
                  Key point 1
                </div>
                Waiting time under FCFS is often long.
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-white/15 pt-4 text-[0.78rem] text-[#AFC0DE]">
          <span>Reader · Reviewers · Flashcards · Assignments</span>
          <span className="num">Role-based access</span>
        </div>
      </aside>

      <LegalModal
        open={legalModal.open}
        onClose={() => setLegalModal((prev) => ({ ...prev, open: false }))}
        initialTab={legalModal.tab}
      />
    </div>
  );
}
