import { useMemo } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, BookOpenText, ClipboardCheck, Clock, FileText, Layers } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AppShell } from '../../components/common/AppShell';
import { PomodoroTimer } from '../../components/common/PomodoroTimer';
import { DueTodayBanner } from '../../components/assignments/DueTodayBanner';
import { StudentAssignmentsTab } from '../../components/assignments/StudentAssignmentsTab';
import {
  AnnouncementsTab,
  PinnedAnnouncementBanner,
} from '../../components/announcements/AnnouncementsTab';
import { computeStudentAssignmentStats, getDueStatus } from '../../engine/assignmentUtils';
import { isCardDue } from '../../engine/fsrsScheduler';

export function StudentDashboard() {
  const { user, rooms, memberships, modules, cards, assignments, submissions, announcements, seenAnnouncements } = useApp();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const tab =
    rawTab === 'assignments' ? 'assignments' : rawTab === 'announcements' ? 'announcements' : 'rooms';

  const { myRooms, roomMap, myModules, myAssignments, myAnnouncements, unreadAnnouncements, submissionByAssignmentId, roomStats, asgnStats } =
    useMemo(() => {
      const enrolledIds = new Set(
        memberships.filter((m) => m.user_id === user?.id).map((m) => m.room_id)
      );
      const visibleRooms =
        enrolledIds.size > 0 ? rooms.filter((r) => enrolledIds.has(r.id)) : rooms;
      const visibleRoomIds = new Set(visibleRooms.map((r) => r.id));
      const rMap = new Map(visibleRooms.map((r) => [r.id, r]));

      const subMap = new Map();
      for (const s of submissions) {
        if (s.student_id === user?.id) subMap.set(s.assignment_id, s);
      }

      const visibleModules = modules.filter((m) => visibleRoomIds.has(m.room_id));
      const visibleAssignments = assignments.filter((a) => visibleRoomIds.has(a.room_id));
      const visibleAnnouncements = announcements.filter(
        (a) => a.room_id === null || visibleRoomIds.has(a.room_id)
      );
      const seenSet = new Set(seenAnnouncements?.[user?.id] || []);
      const unread = visibleAnnouncements.filter((a) => !seenSet.has(a.id)).length;

      const modCounts = new Map();
      for (const m of visibleModules) {
        modCounts.set(m.room_id, (modCounts.get(m.room_id) || 0) + 1);
      }

      const now = new Date();
      const roomAsgn = new Map();
      for (const a of visibleAssignments) {
        const entry = roomAsgn.get(a.room_id) || { total: 0, urgent: 0 };
        entry.total += 1;
        const sub = subMap.get(a.id);
        const done = Boolean(sub?.submitted_at || sub?.grade);
        if (!done && getDueStatus(a.due_at, now).urgent) entry.urgent += 1;
        roomAsgn.set(a.room_id, entry);
      }

      const statsByRoom = new Map();
      for (const r of visibleRooms) {
        const aEntry = roomAsgn.get(r.id) || { total: 0, urgent: 0 };
        statsByRoom.set(r.id, {
          modules: modCounts.get(r.id) || 0,
          assignments: aEntry.total,
          urgent: aEntry.urgent,
        });
      }

      return {
        myRooms: visibleRooms,
        roomMap: rMap,
        myModules: visibleModules,
        myAssignments: visibleAssignments,
        myAnnouncements: visibleAnnouncements,
        unreadAnnouncements: unread,
        submissionByAssignmentId: subMap,
        roomStats: statsByRoom,
        asgnStats: computeStudentAssignmentStats(visibleAssignments, subMap, now),
      };
    }, [user?.id, rooms, memberships, modules, assignments, submissions, announcements, seenAnnouncements]);

  const resumeModule = myModules[0] || null;
  const resumePage = resumeModule?.pages?.[0]?.index || 1;
  const dueCount = useMemo(() => {
    const modIds = new Set(myModules.map((m) => m.id));
    return cards.filter((c) => modIds.has(c.module_id) && isCardDue(c)).length;
  }, [cards, myModules]);

  function switchTab(next) {
    setSearchParams(next === 'rooms' ? {} : { tab: next });
  }

  function handleTabKeyDown(e) {
    const order = ['rooms', 'assignments', 'announcements'];
    const idx = order.indexOf(tab);
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      switchTab(order[(idx + 1) % order.length]);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      switchTab(order[(idx - 1 + order.length) % order.length]);
    }
  }

  function openAssignmentFromBanner(assignment) {
    navigate(`/student/assignments/${assignment.id}`);
  }

  const header = (
    <>
      <div>
        <h1 className="text-[1.06rem] font-semibold text-[var(--ink)]">
          {tab === 'assignments'
            ? 'Assignments & Grades'
            : tab === 'announcements'
            ? 'Announcements'
            : 'Enrolled Rooms'}
        </h1>
        <p className="text-[0.84rem] text-[var(--mute)]">
          {user?.full_name} · {myRooms.length} active course{myRooms.length === 1 ? '' : 's'}
        </p>
      </div>
      <div className="flex-1" />
      <div
        className="ap-tabs"
        role="tablist"
        aria-label="Student workspace section"
        onKeyDown={handleTabKeyDown}
      >
        <button
          id="student-tab-rooms"
          type="button"
          role="tab"
          aria-selected={tab === 'rooms'}
          onClick={() => switchTab('rooms')}
          className="ap-tab"
        >
          Rooms <span className="num ml-1">{myRooms.length}</span>
        </button>
        <button
          id="student-tab-assignments"
          type="button"
          role="tab"
          aria-selected={tab === 'assignments'}
          onClick={() => switchTab('assignments')}
          className="ap-tab inline-flex items-center gap-1.5"
        >
          <span>Assignments</span>
          {asgnStats.urgentCount > 0 ? (
            <span
              title={`${asgnStats.urgentCount} due soon of ${myAssignments.length}`}
              className="num rounded-full bg-[var(--miss)] px-1.5 py-0.5 text-[0.68rem] font-semibold text-white"
            >
              {asgnStats.urgentCount}
            </span>
          ) : (
            <span className="num">{myAssignments.length}</span>
          )}
        </button>
        <button
          id="student-tab-announcements"
          type="button"
          role="tab"
          aria-selected={tab === 'announcements'}
          onClick={() => switchTab('announcements')}
          className="ap-tab inline-flex items-center gap-1.5"
        >
          <span>Announcements</span>
          {unreadAnnouncements > 0 ? (
            <span
              title={`${unreadAnnouncements} unread of ${myAnnouncements.length}`}
              className="num rounded-full bg-[var(--navy)] px-1.5 py-0.5 text-[0.68rem] font-semibold text-white"
            >
              {unreadAnnouncements}
            </span>
          ) : (
            <span className="num">{myAnnouncements.length}</span>
          )}
        </button>
      </div>
      <PomodoroTimer />
      {resumeModule && tab === 'rooms' && (
        <Link to={`/student/modules/${resumeModule.id}`} className="ap-btn">
          <BookOpenText className="h-4 w-4" />
          Resume reading
        </Link>
      )}
    </>
  );

  return (
    <AppShell header={header}>
      <main className="ap-page space-y-6">
        {tab !== 'assignments' && (
          <DueTodayBanner
            assignments={myAssignments}
            submissionByAssignmentId={submissionByAssignmentId}
            roomMap={roomMap}
            onSelectAssignment={openAssignmentFromBanner}
          />
        )}

        {tab === 'assignments' ? (
          <div role="tabpanel" aria-labelledby="student-tab-assignments">
            <StudentAssignmentsTab
              assignments={myAssignments}
              roomMap={roomMap}
              showRoomBadge
            />
          </div>
        ) : tab === 'announcements' ? (
          <div role="tabpanel" aria-labelledby="student-tab-announcements">
            <AnnouncementsTab />
          </div>
        ) : (
          <div role="tabpanel" aria-labelledby="student-tab-rooms" className="space-y-6">
            <PinnedAnnouncementBanner
              announcements={myAnnouncements}
              roomMap={roomMap}
              onOpen={() => switchTab('announcements')}
            />
            {resumeModule && (
              <section className="ap-sheet flex flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-6">
                <div>
                  <div className="mb-1 flex items-center gap-2 text-[0.78rem] text-[var(--mute)]">
                    <i className="inline-block h-2.5 w-2.5 rounded-[3px] bg-[var(--hl)]" />
                    <span>Continue where you left off</span>
                    <span className="num">
                      · p. {resumePage} of {resumeModule.total_pages}
                    </span>
                  </div>
                  <h2 className="font-serif-doc text-[1.28rem] font-semibold text-[var(--ink)]">
                    {resumeModule.title}
                  </h2>
                  <p className="mt-0.5 text-[0.86rem] text-[var(--mute)]">
                    {dueCount} flashcard{dueCount === 1 ? '' : 's'} due for review across your
                    modules.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <Link
                    to={`/student/modules/${resumeModule.id}?tab=practice`}
                    className="ap-btn-ghost"
                  >
                    <Layers className="h-4 w-4" />
                    Review due cards ({dueCount})
                  </Link>
                  <Link to={`/student/modules/${resumeModule.id}`} className="ap-btn">
                    Open sheet
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              </section>
            )}

            <section className="ap-card overflow-hidden">
              <div className="flex items-center justify-between border-b border-[var(--rule)] px-4 py-4 sm:px-6">
                <h2 className="text-[0.98rem] font-semibold text-[var(--ink)]">Your Course Rooms</h2>
                <span className="num text-[var(--mute)]">
                  {myRooms.length} room{myRooms.length === 1 ? '' : 's'}
                </span>
              </div>

              {myRooms.length === 0 ? (
                <div className="p-8 text-center text-[0.9rem] text-[var(--mute)]">
                  No course rooms yet. Sign in as an Admin to create a room and enroll your account.
                </div>
              ) : (
                <div className="divide-y divide-[var(--rule)]">
                  {myRooms.map((room) => {
                    const counts = roomStats.get(room.id) || { modules: 0, assignments: 0, urgent: 0 };
                    return (
                      <Link
                        key={room.id}
                        to={`/student/rooms/${room.id}`}
                        className="flex flex-wrap items-center justify-between gap-4 px-4 py-4 transition-colors hover:bg-[#F7F9FC] sm:px-6"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="num rounded bg-[var(--navy)] px-2 py-0.5 text-[0.74rem] text-white">
                              {room.code}
                            </span>
                            <h3 className="text-[1rem] font-semibold text-[var(--ink)]">{room.name}</h3>
                            {counts.urgent > 0 && (
                              <span className="inline-flex items-center gap-1 rounded bg-[var(--miss-soft)] px-2 py-0.5 text-[0.74rem] font-medium text-[#8E2514]">
                                <Clock className="h-3.5 w-3.5" />
                                {counts.urgent} due soon
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-[0.84rem] text-[var(--mute)]">
                            {room.instructor}
                            {room.description ? ` · ${room.description}` : ''}
                          </p>
                        </div>

                        <div className="flex items-center gap-4 text-[0.84rem] text-[var(--mute)]">
                          <span className="inline-flex items-center gap-1.5">
                            <FileText className="h-4 w-4" />
                            <span className="num text-[var(--ink)]">{counts.modules}</span> module
                            {counts.modules === 1 ? '' : 's'}
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <ClipboardCheck className="h-4 w-4" />
                            <span className="num text-[var(--ink)]">{counts.assignments}</span> assignment
                            {counts.assignments === 1 ? '' : 's'}
                          </span>
                          <ArrowRight className="h-4 w-4 text-[var(--navy)]" />
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </AppShell>
  );
}
