import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowUpRight, AlertCircle, BadgeCheck, FileText, Layers, Megaphone, Plus, Trash2, Upload } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AppShell } from '../../components/common/AppShell';
import { Modal } from '../../components/common/Modal';
import { Tooltip } from '../../components/common/Tooltip';
import { TeacherAssignmentsTab } from '../../components/assignments/TeacherAssignmentsTab';
import { AnnouncementsTab } from '../../components/announcements/AnnouncementsTab';
import { RoomChatTab } from '../../components/chat/RoomChatTab';

export function TeacherDashboard() {
  const {
    user,
    rooms,
    memberships,
    modules,
    assignments,
    announcements,
    roomMessages,
    uploadModule,
    deleteModule,
    publishOfficialDeck,
  } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const tab =
    rawTab === 'assignments'
      ? 'assignments'
      : rawTab === 'announcements'
      ? 'announcements'
      : rawTab === 'chat'
      ? 'chat'
      : 'modules';

  const assignedRoomIds = new Set(
    memberships
      .filter((m) => m.user_id === user?.id && m.role_in_room === 'teacher')
      .map((m) => m.room_id)
  );
  const myRooms =
    assignedRoomIds.size > 0 ? rooms.filter((r) => assignedRoomIds.has(r.id)) : rooms;

  const [selectedRoomId, setSelectedRoomId] = useState(myRooms[0]?.id || rooms[0]?.id || '');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [createAsgnOpen, setCreateAsgnOpen] = useState(false);
  const [createAnnOpen, setCreateAnnOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [fileType, setFileType] = useState('pdf');
  const [selectedFile, setSelectedFile] = useState(null);
  const [sampleText, setSampleText] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [notice, setNotice] = useState('');
  const [pendingDeleteMod, setPendingDeleteMod] = useState(null);
  const [deletingMod, setDeletingMod] = useState(false);

  useEffect(() => {
    if (searchParams.get('upload') === '1') {
      setUploadOpen(true);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!selectedRoomId && myRooms[0]?.id) {
      setSelectedRoomId(myRooms[0].id);
    }
  }, [selectedRoomId, myRooms]);

  function closeUpload() {
    setUploadOpen(false);
    setUploadError('');
    if (searchParams.get('upload')) setSearchParams({});
  }

  function handleFilePick(e) {
    const file = e.target.files?.[0];
    setUploadError('');
    if (!file) {
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (['pdf', 'docx', 'pptx'].includes(ext)) setFileType(ext);
    if (!title.trim()) {
      setTitle(file.name.replace(/\.(pdf|docx|pptx)$/i, ''));
    }
  }

  async function handleUploadSubmit(e) {
    e.preventDefault();
    if (!title.trim() || !selectedRoomId) return;
    setUploadError('');
    setUploading(true);
    try {
      const res = await uploadModule({
        roomId: selectedRoomId,
        title,
        fileType,
        file: selectedFile,
        sampleText,
      });
      if (res?.error) {
        setUploadError(res.error);
        return;
      }
      const mod = res.module;
      setNotice(
        `Parsed and uploaded "${mod.title}" (${mod.file_type.toUpperCase()}, ${mod.total_pages} clean page${mod.total_pages === 1 ? '' : 's'}).`
      );
      setTitle('');
      setSelectedFile(null);
      setSampleText('');
      closeUpload();
    } finally {
      setUploading(false);
    }
  }

  async function handlePublishDeck(mod) {
    const res = await publishOfficialDeck(mod.id);
    if (res?.error) {
      setNotice(`Error publishing deck: ${res.error}`);
      return;
    }
    setNotice(
      `Published Official Class Deck for "${mod.title}" (${res.count} card${res.count === 1 ? '' : 's'} added).`
    );
  }

  async function handleConfirmDeleteModule() {
    if (!pendingDeleteMod) return;
    setDeletingMod(true);
    try {
      const res = await deleteModule(pendingDeleteMod.id);
      if (res?.error) {
        setNotice(`Could not delete module: ${res.error}`);
      } else {
        setNotice(`Deleted module "${pendingDeleteMod.title}".`);
      }
      setPendingDeleteMod(null);
    } finally {
      setDeletingMod(false);
    }
  }

  const activeRoom = myRooms.find((r) => r.id === selectedRoomId) || myRooms[0];
  const roomModules = modules.filter((m) => m.room_id === activeRoom?.id);
  const roomAssignmentCount = assignments.filter((a) => a.room_id === activeRoom?.id).length;
  const roomChatCount = roomMessages.filter((m) => m.room_id === activeRoom?.id).length;
  const myRoomIds = new Set(myRooms.map((r) => r.id));
  const announcementCount = announcements.filter(
    (a) => a.room_id === null || myRoomIds.has(a.room_id)
  ).length;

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

  const header = (
    <>
      <div>
        <h1 className="text-[1.06rem] font-semibold text-[var(--ink)]">Teacher Workspace</h1>
        <p className="text-[0.84rem] text-[var(--mute)]">
          {user?.full_name} · Modules, Class Decks &amp; Assignments
        </p>
      </div>
      <div className="flex-1" />
      <div
        className="ap-tabs"
        role="tablist"
        aria-label="Teacher workspace section"
        onKeyDown={handleTabKeyDown}
      >
        <button
          id="teacher-tab-modules"
          type="button"
          role="tab"
          aria-selected={tab === 'modules'}
          onClick={() => switchTab('modules')}
          className="ap-tab"
        >
          Modules <span className="num ml-1">{roomModules.length}</span>
        </button>
        <button
          id="teacher-tab-assignments"
          type="button"
          role="tab"
          aria-selected={tab === 'assignments'}
          onClick={() => switchTab('assignments')}
          className="ap-tab"
        >
          Assignments <span className="num ml-1">{roomAssignmentCount}</span>
        </button>
        <button
          id="teacher-tab-announcements"
          type="button"
          role="tab"
          aria-selected={tab === 'announcements'}
          onClick={() => switchTab('announcements')}
          className="ap-tab"
        >
          Announcements <span className="num ml-1">{announcementCount}</span>
        </button>
        <button
          id="teacher-tab-chat"
          type="button"
          role="tab"
          aria-selected={tab === 'chat'}
          onClick={() => switchTab('chat')}
          className="ap-tab"
        >
          Chat <span className="num ml-1">{roomChatCount}</span>
        </button>
      </div>
      {tab === 'assignments' ? (
        <button
          type="button"
          disabled={!activeRoom}
          onClick={() => setCreateAsgnOpen(true)}
          className="ap-btn"
        >
          <Plus className="h-4 w-4" />
          New assignment
        </button>
      ) : tab === 'announcements' ? (
        <button
          type="button"
          disabled={!myRooms.length}
          onClick={() => setCreateAnnOpen(true)}
          className="ap-btn"
        >
          <Megaphone className="h-4 w-4" />
          Post announcement
        </button>
      ) : tab === 'chat' ? null : (
        <button type="button" onClick={() => setUploadOpen(true)} className="ap-btn">
          <Upload className="h-4 w-4" />
          Upload module
        </button>
      )}
    </>
  );

  return (
    <AppShell header={header}>
      <main className="ap-page space-y-5">
        {notice && (
          <div role="status" className="rounded-[9px] bg-[var(--deck-soft)] px-4 py-2.5 text-[0.86rem] text-[#155937]">
            {notice}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {myRooms.map((room) => (
            <button
              key={room.id}
              type="button"
              onClick={() => setSelectedRoomId(room.id)}
              className={`inline-flex items-center gap-2 rounded-[9px] px-3.5 py-2 text-[0.88rem] font-medium transition-colors ${
                activeRoom?.id === room.id
                  ? 'bg-[var(--navy)] text-white'
                  : 'bg-white text-[var(--ink)] hover:bg-[#F3F5F9]'
              }`}
            >
              <span className="num text-[0.76rem] opacity-85">{room.code}</span>
              <span>{room.name}</span>
            </button>
          ))}
        </div>

        {tab === 'assignments' ? (
          <div role="tabpanel" aria-labelledby="teacher-tab-assignments">
            <TeacherAssignmentsTab
              activeRoom={activeRoom}
              myRooms={myRooms}
              createOpen={createAsgnOpen}
              onOpenCreate={() => setCreateAsgnOpen(true)}
              onCloseCreate={() => setCreateAsgnOpen(false)}
              onNotice={setNotice}
            />
          </div>
        ) : tab === 'announcements' ? (
          <div role="tabpanel" aria-labelledby="teacher-tab-announcements">
            <AnnouncementsTab
              allowedRooms={myRooms}
              createOpenExternal={createAnnOpen}
              onCloseCreateExternal={() => setCreateAnnOpen(false)}
            />
          </div>
        ) : tab === 'chat' ? (
          <div role="tabpanel" aria-labelledby="teacher-tab-chat">
            <RoomChatTab room={activeRoom} />
          </div>
        ) : (
        <section role="tabpanel" aria-labelledby="teacher-tab-modules" className="ap-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] px-4 py-4 sm:px-6">
            <div>
              <h2 className="text-[1rem] font-semibold text-[var(--ink)]">
                {activeRoom ? `${activeRoom.code} — ${activeRoom.name}` : 'No assigned rooms yet'}
              </h2>
              {activeRoom?.description && (
                <p className="text-[0.84rem] text-[var(--mute)]">{activeRoom.description}</p>
              )}
            </div>
            <span className="num text-[var(--mute)]">{roomModules.length} modules</span>
          </div>

          {roomModules.length === 0 ? (
            <div className="p-8 text-center text-[0.88rem] text-[var(--mute)]">
              No modules in this room yet. Click <strong className="text-[var(--ink)]">Upload module</strong> to parse and distribute a PDF, DOCX, or PPTX.
            </div>
          ) : (
            <div className="divide-y divide-[var(--rule)]">
              {roomModules.map((mod) => (
                <div
                  key={mod.id}
                  className="flex flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6"
                >
                  <div className="flex items-start gap-3">
                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[var(--ground)] text-[var(--navy)]">
                      <FileText className="h-5 w-5" strokeWidth={1.75} />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-[0.96rem] font-semibold text-[var(--ink)]">
                          {mod.title}
                        </h3>
                        <span className="num rounded bg-[var(--ground)] px-1.5 py-0.5 text-[0.7rem] uppercase text-[var(--mute)]">
                          {mod.file_type}
                        </span>
                        {mod.has_official_deck && (
                          <span className="inline-flex items-center gap-1 rounded bg-[var(--deck-soft)] px-2 py-0.5 text-[0.74rem] font-medium text-[#155937]">
                            <BadgeCheck className="h-3.5 w-3.5" />
                            Class Deck live
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[0.82rem] text-[var(--mute)]">
                        {mod.total_pages} pages · Updated {mod.updated_at}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={`/student/modules/${mod.id}`} className="ap-btn-ghost">
                      Preview sheet
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => handlePublishDeck(mod)}
                      className="ap-btn-ghost"
                    >
                      <Layers className="h-4 w-4 text-[var(--navy)]" />
                      {mod.has_official_deck ? 'Refresh Class Deck' : 'Publish Class Deck'}
                    </button>
                    <Tooltip content={`Delete ${mod.title}`}>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteMod(mod)}
                        aria-label={`Delete ${mod.title}`}
                        className="grid h-9 w-9 place-items-center rounded-lg border border-[var(--rule)] text-[var(--mute)] transition-colors hover:border-[#E7B5AC] hover:bg-[var(--miss-soft)] hover:text-[var(--miss)]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </Tooltip>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
        )}
      </main>

      <Modal
        open={uploadOpen}
        onClose={closeUpload}
        title="Upload course module"
        subtitle="Upload PDF, DOCX, or PPTX course materials for your students."
      >
        <form onSubmit={handleUploadSubmit} className="space-y-4">
          {uploadError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[9px] bg-[var(--miss-soft)] px-3.5 py-2.5 text-[0.84rem] text-[#8E2514]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--miss)]" />
              <span>{uploadError}</span>
            </div>
          )}

          <div>
            <label htmlFor="upload-room" className="mb-1 block text-[0.85rem] font-medium">
              Course room
            </label>
            <select
              id="upload-room"
              value={selectedRoomId}
              onChange={(e) => setSelectedRoomId(e.target.value)}
              className="ap-input"
            >
              {myRooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.code} — {r.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="upload-file" className="mb-1 block text-[0.85rem] font-medium">
              Module file (.pdf, .docx, .pptx — max 25 MB)
            </label>
            <input
              id="upload-file"
              type="file"
              accept=".pdf,.docx,.pptx"
              onChange={handleFilePick}
              className="ap-input text-[0.85rem]"
            />
            {selectedFile && (
              <p className="mt-1 text-[0.78rem] text-[var(--mute)]">
                Selected: {selectedFile.name} ({Math.max(1, Math.round(selectedFile.size / 1024))} KB)
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_110px]">
            <div>
              <label htmlFor="upload-title" className="mb-1 block text-[0.85rem] font-medium">
                Module title
              </label>
              <input
                id="upload-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Module 6: Virtual Memory"
                className="ap-input"
              />
            </div>
            <div>
              <label htmlFor="upload-type" className="mb-1 block text-[0.85rem] font-medium">
                Format
              </label>
              <select
                id="upload-type"
                value={fileType}
                onChange={(e) => setFileType(e.target.value)}
                className="ap-input uppercase"
              >
                <option value="pdf">PDF</option>
                <option value="docx">DOCX</option>
                <option value="pptx">PPTX</option>
              </select>
            </div>
          </div>

          {!selectedFile && (
            <div>
              <label htmlFor="upload-text" className="mb-1 block text-[0.85rem] font-medium">
                Or paste plain study notes (used when no file is attached)
              </label>
              <textarea
                id="upload-text"
                rows={3}
                value={sampleText}
                onChange={(e) => setSampleText(e.target.value)}
                placeholder="Paging: memory-management scheme that avoids contiguous allocation."
                className="ap-input"
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={closeUpload} className="ap-btn-ghost">
              Cancel
            </button>
            <button type="submit" disabled={uploading} className="ap-btn">
              <Upload className="h-4 w-4" />
              {uploading ? 'Parsing & uploading…' : 'Publish module'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(pendingDeleteMod)}
        onClose={() => setPendingDeleteMod(null)}
        closedBy="closerequest"
        title="Delete course module?"
        subtitle={pendingDeleteMod?.title}
      >
        <p className="text-[0.9rem] text-[var(--mute)]">
          This permanently removes the uploaded file, reviewers, and flashcard decks linked to this module.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            autoFocus
            disabled={deletingMod}
            onClick={() => setPendingDeleteMod(null)}
            className="ap-btn-ghost"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deletingMod}
            onClick={handleConfirmDeleteModule}
            className="inline-flex items-center gap-2 rounded-[9px] bg-[var(--miss)] px-4 py-2 text-[0.88rem] font-semibold text-white transition-colors hover:bg-[#B83823]"
          >
            <Trash2 className="h-4 w-4" />
            {deletingMod ? 'Deleting…' : 'Delete module'}
          </button>
        </div>
      </Modal>
    </AppShell>
  );
}
