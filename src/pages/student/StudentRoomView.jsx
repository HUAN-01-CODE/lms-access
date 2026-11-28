import { useMemo } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, BadgeCheck, FileText } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AppShell } from '../../components/common/AppShell';
import { PomodoroTimer } from '../../components/common/PomodoroTimer';
import { DueTodayBanner } from '../../components/assignments/DueTodayBanner';
import { StudentAssignmentsTab } from '../../components/assignments/StudentAssignmentsTab';
import {
  AnnouncementsTab,
  PinnedAnnouncementBanner,
} from '../../components/announcements/AnnouncementsTab';
import { RoomChatTab } from '../../components/chat/RoomChatTab';
import { computeStudentAssignmentStats } from '../../engine/assignmentUtils';

export function StudentRoomView() {
  const { roomId } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, rooms, modules, cards, assignments, submissions, announcements, roomMessages } = useApp();
  const rawTab = searchParams.get('tab');
  const tab =
    rawTab === 'assignments'
      ? 'assignments'
      : rawTab === 'announcements'
      ? 'announcements'
      : rawTab === 'chat'
      ? 'chat'
      : 'modules';

  const room = rooms.find((r) => r.id === roomId) || rooms[0] || null;

  const { roomModules, roomAssignments, roomAnnouncements, roomChatCount, cardCounts, submissionMap, roomMap, asgnStats } =
    useMemo(() => {
      const mods = room ? modules.filter((m) => m.room_id === room.id) : [];
      const asgns = room ? assignments.filter((a) => a.room_id === room.id) : [];
      const anns = room
        ? announcements.filter((a) => a.room_id === room.id || a.room_id === null)
        : [];
      const chatCount = room ? roomMessages.filter((m) => m.room_id === room.id).length : 0;

      const cMap = new Map();
      for (const c of cards) {
        cMap.set(c.module_id, (cMap.get(c.module_id) || 0) + 1);
      }

      const subMap = new Map();
      for (const s of submissions) {
        if (s.student_id === user?.id) subMap.set(s.assignment_id, s);
      }

      return {
        roomModules: mods,
        roomAssignments: asgns,
        roomAnnouncements: anns,
        roomChatCount: chatCount,
        cardCounts: cMap,
        submissionMap: subMap,
        roomMap: room ? new Map([[room.id, room]]) : new Map(),
        asgnStats: computeStudentAssignmentStats(asgns, subMap),
      };
    }, [room, modules, assignments, announcements, roomMessages, cards, submissions, user?.id]);

  function switchTab(next) {
    setSearchParams(next === 'modules' ? {} : { tab: next });
  }

  function handleTabKeyDown(e) {
    const order = ['modules', 'assignments', 'announcements', 'chat'];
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
      <div className="flex items-center gap-2.5">
        <Link
          to="/student"
          aria-label="Back to rooms"
          className="grid h-8 w-8 place-items-center rounded-lg text-[var(--mute)] transition-colors hover:bg-[var(--ground-2)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <h1 className="text-[1.06rem] font-semibold text-[var(--ink)]">
            {room ? `${room.code} — ${room.name}` : 'Course Room'}
          </h1>
          <p className="text-[0.84rem] text-[var(--mute)]">{room?.instructor || 'Not found'}</p>
        </div>
      </div>
      <div className="flex-1" />
      <div
        className="ap-tabs"
        role="tablist"
        aria-label="Course room section"
        onKeyDown={handleTabKeyDown}
      >
        <button
          id="room-tab-modules"
          type="button"
          role="tab"
          aria-selected={tab === 'modules'}
          onClick={() => switchTab('modules')}
          className="ap-tab"
        >
          Modules <span className="num ml-1">{roomModules.length}</span>
        </button>
        <button
          id="room-tab-assignments"
          type="button"
          role="tab"
          aria-selected={tab === 'assignments'}
          onClick={() => switchTab('assignments')}
          className="ap-tab inline-flex items-center gap-1.5"
        >
          <span>Assignments</span>
          {asgnStats.urgentCount > 0 ? (
            <span
              title={`${asgnStats.urgentCount} due soon of ${roomAssignments.length}`}
              className="num rounded-full bg-[var(--miss)] px-1.5 py-0.5 text-[0.68rem] font-semibold text-white"
            >
              {asgnStats.urgentCount}
            </span>
          ) : (
            <span className="num">{roomAssignments.length}</span>
          )}
        </button>
        <button
          id="room-tab-announcements"
          type="button"
          role="tab"
          aria-selected={tab === 'announcements'}
          onClick={() => switchTab('announcements')}
          className="ap-tab"
        >
          Announcements <span className="num ml-1">{roomAnnouncements.length}</span>
        </button>
        <button
          id="room-tab-chat"
          type="button"
          role="tab"
          aria-selected={tab === 'chat'}
          onClick={() => switchTab('chat')}
          className="ap-tab"
        >
          Chat <span className="num ml-1">{roomChatCount}</span>
        </button>
      </div>
      <PomodoroTimer />
    </>
  );

  return (
    <AppShell header={header}>
      <main className="ap-page space-y-5">
        {room && tab !== 'assignments' && (
          <DueTodayBanner
            assignments={roomAssignments}
            submissionByAssignmentId={submissionMap}
            roomMap={roomMap}
            onSelectAssignment={openAssignmentFromBanner}
          />
        )}

        {tab === 'assignments' ? (
          <div role="tabpanel" aria-labelledby="room-tab-assignments">
            <StudentAssignmentsTab
              assignments={roomAssignments}
              roomMap={roomMap}
              showRoomBadge={false}
            />
          </div>
        ) : tab === 'announcements' ? (
          <div role="tabpanel" aria-labelledby="room-tab-announcements">
            <AnnouncementsTab room={room} />
          </div>
        ) : tab === 'chat' ? (
          <div role="tabpanel" aria-labelledby="room-tab-chat">
            <RoomChatTab room={room} />
          </div>
        ) : (
          <div role="tabpanel" aria-labelledby="room-tab-modules" className="space-y-5">
            {room && (
              <PinnedAnnouncementBanner
                announcements={roomAnnouncements}
                roomMap={roomMap}
                onOpen={() => switchTab('announcements')}
              />
            )}
            <section className="ap-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--rule)] px-4 py-4 sm:px-6">
              <h2 className="text-[0.98rem] font-semibold text-[var(--ink)]">Course Modules</h2>
              <span className="num text-[var(--mute)]">
                {roomModules.length} file{roomModules.length === 1 ? '' : 's'}
              </span>
            </div>

            {!room ? (
              <div className="p-8 text-center text-[0.9rem] text-[var(--mute)]">
                Room not found.{' '}
                <Link to="/student" className="font-semibold text-[var(--navy)] hover:underline">
                  Return to Enrolled Rooms
                </Link>
                .
              </div>
            ) : roomModules.length === 0 ? (
              <div className="p-8 text-center text-[0.9rem] text-[var(--mute)]">
                No modules uploaded to {room.code} yet.
              </div>
            ) : (
              <div className="divide-y divide-[var(--rule)]">
                {roomModules.map((mod) => {
                  const cardCount = cardCounts.get(mod.id) || 0;
                  return (
                    <Link
                      key={mod.id}
                      to={`/student/modules/${mod.id}`}
                      className="flex flex-wrap items-center justify-between gap-4 px-4 py-4 transition-colors hover:bg-[#F7F9FC] sm:px-6"
                    >
                      <div className="flex items-start gap-3.5">
                        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[var(--ground)] text-[var(--navy)]">
                          <FileText className="h-5 w-5" strokeWidth={1.75} />
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-[0.98rem] font-semibold text-[var(--ink)]">
                              {mod.title}
                            </h3>
                            <span className="num rounded bg-[var(--ground)] px-1.5 py-0.5 text-[0.7rem] uppercase text-[var(--mute)]">
                              {mod.file_type}
                            </span>
                            {mod.has_official_deck && (
                              <span className="inline-flex items-center gap-1 rounded bg-[var(--deck-soft)] px-2 py-0.5 text-[0.74rem] font-medium text-[#155937]">
                                <BadgeCheck className="h-3.5 w-3.5" />
                                Official Class Deck
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[0.83rem] text-[var(--mute)]">
                            {mod.total_pages} pages · {cardCount} cards · Updated {mod.updated_at}
                          </p>
                        </div>
                      </div>

                      <span className="inline-flex items-center gap-1.5 text-[0.86rem] font-semibold text-[var(--navy)]">
                        Open workspace
                        <ArrowRight className="h-4 w-4" />
                      </span>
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
