import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Copy,
  Heart,
  LogOut,
  Pause,
  Play,
  PlusCircle,
  RotateCcw,
  Send,
  Timer,
  Users,
  XCircle,
  Cloud,
  Sparkles,
} from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useApp } from '../context/AppContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { mapStudyRoomMessageDoc, mapStudyRoomParticipantDoc } from '../lib/firestoreStore';
import { APP_COPY } from '../lib/i18n';
import { FrogyMascot } from '../components/FrogyMascot';
import { StudyRoom, StudyRoomMessage, StudyRoomParticipant } from '../types';

export function StudyRoomPage() {
  const {
    user,
    firebaseUser,
    isFirebaseMode,
    studyRooms,
    language,
    setAuthModalOpen,
    createStudyRoom,
    joinStudyRoomByCode,
    joinStudyRoomById,
    leaveStudyRoom,
    closeStudyRoom,
    updateRoomTimer,
    updateRoomParticipantStatus,
    sendRoomMessage,
    logFocusMinutes,
    showToast,
  } = useApp();

  const t = APP_COPY[language].rooms;
  const [searchParams, setSearchParams] = useSearchParams();

  // Create & Join forms
  const [roomName, setRoomName] = useState('');
  const [subject, setSubject] = useState('');
  const [durationMins, setDurationMins] = useState(25);
  const [creating, setCreating] = useState(false);

  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);

  // Active room state
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [participants, setParticipants] = useState<StudyRoomParticipant[]>([]);
  const [messages, setMessages] = useState<StudyRoomMessage[]>([]);
  const [chatText, setChatText] = useState('');
  const [statusInput, setStatusInput] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);

  const activeRoom: StudyRoom | null = useMemo(
    () => studyRooms.find((r) => r.id === activeRoomId) || null,
    [studyRooms, activeRoomId]
  );

  // Auto-join from ?room=INVITECODE query param
  useEffect(() => {
    const codeParam = searchParams.get('room');
    if (!codeParam || !user || activeRoomId) return;
    void (async () => {
      const matched = await joinStudyRoomByCode(codeParam);
      if (matched) {
        setActiveRoomId(matched.id);
        setStatusInput(matched.subject || '');
      }
    })();
  }, [searchParams, user, activeRoomId, joinStudyRoomByCode]);

  // Listen to active room participants & messages (Firestore when signed in, local state in preview)
  useEffect(() => {
    if (!activeRoom) {
      setParticipants([]);
      setMessages([]);
      return;
    }

    if (!firebaseUser) {
      if (user) {
        const nowIso = new Date().toISOString();
        setParticipants([
          {
            id: user.id,
            roomId: activeRoom.id,
            userId: user.id,
            name: user.name,
            statusText: statusInput || activeRoom.subject,
            isFocusing: activeRoom.isRunning,
            equippedHat: user.equippedHat,
            equippedGlasses: user.equippedGlasses,
            equippedMascot: user.equippedMascot,
            joinedAt: nowIso,
            updatedAt: nowIso,
            isCurrentUser: true,
          },
        ]);
      }
      return;
    }

    const uid = firebaseUser.uid;
    const unsubParticipants = onSnapshot(
      query(collection(db, `studyRooms/${activeRoom.id}/participants`), where('roomId', '==', activeRoom.id)),
      (snap) => {
        const list = snap.docs.map((d) => mapStudyRoomParticipantDoc(d.data(), uid));
        list.sort((a, b) => new Date(a.joinedAt).getTime() - new Date(b.joinedAt).getTime());
        setParticipants(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `studyRooms/${activeRoom.id}/participants`)
    );

    const unsubMessages = onSnapshot(
      query(collection(db, `studyRooms/${activeRoom.id}/messages`), where('roomId', '==', activeRoom.id)),
      (snap) => {
        const list = snap.docs.map((d) => mapStudyRoomMessageDoc(d.data()));
        list.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        setMessages(list.slice(-60));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `studyRooms/${activeRoom.id}/messages`)
    );

    return () => {
      unsubParticipants();
      unsubMessages();
    };
  }, [activeRoom?.id, firebaseUser, user, statusInput, activeRoom?.isRunning, activeRoom?.subject]);

  // Synchronized Room Countdown calculation
  useEffect(() => {
    if (!activeRoom) return;
    const updateTick = () => {
      if (activeRoom.isRunning && activeRoom.timerEndsAt) {
        const diff = Math.max(0, Math.round((new Date(activeRoom.timerEndsAt).getTime() - Date.now()) / 1000));
        setSecondsLeft(diff);
      } else {
        setSecondsLeft(activeRoom.focusMinutes * 60);
      }
    };
    updateTick();
    if (!activeRoom.isRunning) return;
    const id = window.setInterval(updateTick, 1000);
    return () => window.clearInterval(id);
  }, [activeRoom?.isRunning, activeRoom?.timerEndsAt, activeRoom?.focusMinutes]);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomName.trim()) return;
    setCreating(true);
    try {
      const created = await createStudyRoom({
        name: roomName.trim(),
        subject: subject.trim() || 'General Study',
        focusMinutes: durationMins,
      });
      setActiveRoomId(created.id);
      setStatusInput(created.subject);
      setRoomName('');
      setSubject('');
      showToast(t.roomCreatedToast, created.inviteCode, 'pink');
    } finally {
      setCreating(false);
    }
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    setJoining(true);
    try {
      const matched = await joinStudyRoomByCode(joinCode);
      if (!matched) {
        showToast(t.notFoundErr, undefined, 'error');
        return;
      }
      setActiveRoomId(matched.id);
      setStatusInput(matched.subject || '');
      setJoinCode('');
    } finally {
      setJoining(false);
    }
  };

  const handleEnterListedRoom = async (room: StudyRoom) => {
    await joinStudyRoomById(room.id, room.subject);
    setActiveRoomId(room.id);
    setStatusInput(room.subject || '');
  };

  const handleLeaveRoom = async () => {
    if (!activeRoom) return;
    await leaveStudyRoom(activeRoom.id);
    setActiveRoomId(null);
    if (searchParams.get('room')) {
      searchParams.delete('room');
      setSearchParams(searchParams, { replace: true });
    }
  };

  const handleCloseRoom = async () => {
    if (!activeRoom) return;
    await closeStudyRoom(activeRoom.id);
    setActiveRoomId(null);
  };

  const handleToggleSharedTimer = async () => {
    if (!activeRoom) return;
    const nextRunning = !activeRoom.isRunning;
    const timerEndsAt = nextRunning
      ? new Date(Date.now() + activeRoom.focusMinutes * 60 * 1000).toISOString()
      : null;
    await updateRoomTimer(activeRoom.id, {
      focusMinutes: activeRoom.focusMinutes,
      isRunning: nextRunning,
      timerEndsAt,
    });
    await updateRoomParticipantStatus(activeRoom.id, statusInput || activeRoom.subject, nextRunning);
    if (!firebaseUser) {
      setMessages((prev) => [
        ...prev,
        {
          id: `msg_${Date.now()}`,
          roomId: activeRoom.id,
          userId: user?.id || 'demo',
          userName: user?.name || (language === 'id' ? 'Pelajar' : 'Scholar'),
          text: nextRunning ? `${t.startSharedBtn} (${activeRoom.focusMinutes}m)` : t.pauseSharedBtn,
          kind: 'timer',
          createdAt: new Date().toISOString(),
        },
      ]);
    }
  };

  const handleResetTimer = async () => {
    if (!activeRoom) return;
    await updateRoomTimer(activeRoom.id, {
      focusMinutes: activeRoom.focusMinutes,
      isRunning: false,
      timerEndsAt: null,
    });
    await updateRoomParticipantStatus(activeRoom.id, statusInput || activeRoom.subject, false);
  };

  const handleLogFocus = async () => {
    if (!activeRoom) return;
    await logFocusMinutes(activeRoom.focusMinutes, activeRoom.subject || activeRoom.name);
    showToast(t.loggedFocusToast(activeRoom.focusMinutes), activeRoom.subject || activeRoom.name, 'sage');
  };

  const handleCopyInvite = async () => {
    if (!activeRoom) return;
    const url = `${window.location.origin}/rooms?room=${encodeURIComponent(activeRoom.inviteCode)}`;
    try {
      await navigator.clipboard.writeText(`${activeRoom.inviteCode} · ${url}`);
      showToast(t.copiedToast, activeRoom.inviteCode, 'sage');
    } catch {
      // ignore
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoom || !chatText.trim()) return;
    const txt = chatText.trim();
    setChatText('');
    if (firebaseUser) {
      await sendRoomMessage(activeRoom.id, txt, 'chat');
    } else if (user) {
      setMessages((prev) => [
        ...prev,
        {
          id: `msg_${Date.now()}`,
          roomId: activeRoom.id,
          userId: user.id,
          userName: user.name,
          text: txt,
          kind: 'chat',
          createdAt: new Date().toISOString(),
        },
      ]);
    }
  };

  const handleSendCheer = async () => {
    if (!activeRoom) return;
    if (firebaseUser) {
      await sendRoomMessage(activeRoom.id, t.cheerText, 'cheer');
    } else if (user) {
      setMessages((prev) => [
        ...prev,
        {
          id: `msg_${Date.now()}`,
          roomId: activeRoom.id,
          userId: user.id,
          userName: user.name,
          text: t.cheerText,
          kind: 'cheer',
          createdAt: new Date().toISOString(),
        },
      ]);
    }
  };

  const minsDisplay = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secsDisplay = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#FF4081] dark:text-[#64ffda]">
              {t.eyebrow}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0a192f] dark:text-[#e6f1ff] mt-0.5">
              {t.title}
            </h1>
            <p className="text-sm text-[#324a6d] dark:text-[#a8b2d1] mt-1 max-w-2xl">
              {t.subtitle}
            </p>
          </div>

          {!isFirebaseMode && (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-[#0f766e] dark:bg-[#64ffda] text-white dark:text-[#0a192f] text-xs font-bold cursor-pointer self-start lg:self-center"
            >
              <Cloud className="w-4 h-4" />
              <span>{t.signInHint}</span>
            </button>
          )}
        </div>
      </section>

      {!activeRoom ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Create Room */}
          <section className="lg:col-span-6 rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff]">
              <PlusCircle className="w-5 h-5 text-[#FF4081]" />
              <h2>{t.createTitle}</h2>
            </div>

            <form onSubmit={handleCreateRoom} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#324a6d] dark:text-[#a8b2d1] mb-1">
                  {t.roomNameLabel}
                </label>
                <input
                  type="text"
                  required
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder={t.roomNamePlaceholder}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#edf4fc] dark:bg-[#0a192f] text-sm text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none focus:border-[#64ffda]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#324a6d] dark:text-[#a8b2d1] mb-1">
                    {t.subjectLabel}
                  </label>
                  <input
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder={t.subjectPlaceholder}
                    className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#edf4fc] dark:bg-[#0a192f] text-sm text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none focus:border-[#64ffda]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#324a6d] dark:text-[#a8b2d1] mb-1">
                    {t.durationLabel}
                  </label>
                  <select
                    value={durationMins}
                    onChange={(e) => setDurationMins(Number(e.target.value))}
                    className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#edf4fc] dark:bg-[#0a192f] text-sm font-mono text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none focus:border-[#64ffda]"
                  >
                    {[15, 25, 45, 60].map((m) => (
                      <option key={m} value={m}>
                        {m} min
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={creating}
                className="w-full min-h-[44px] px-5 py-2.5 rounded-xl bg-[#FF4081] hover:bg-[#E73370] text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-60"
              >
                {creating ? t.creatingBtn : t.createBtn}
              </button>
            </form>
          </section>

          {/* Join by Code + Active Rooms */}
          <div className="lg:col-span-6 space-y-5">
            <section className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 sm:p-6 space-y-3">
              <h2 className="font-display text-base font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                {t.joinTitle}
              </h2>
              <form onSubmit={handleJoinByCode} className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  required
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder={t.joinPlaceholder}
                  className="flex-1 min-h-[42px] px-3.5 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#edf4fc] dark:bg-[#0a192f] font-mono text-sm font-bold uppercase text-[#0a192f] dark:text-[#64ffda] focus:outline-none focus:border-[#64ffda]"
                />
                <button
                  type="submit"
                  disabled={joining}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[#0f766e] dark:bg-[#64ffda] text-white dark:text-[#0a192f] text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  {joining ? t.joiningBtn : t.joinBtn}
                </button>
              </form>
            </section>

            <section className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 sm:p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-[#0a192f] dark:text-[#e6f1ff] flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#0284c7] dark:text-[#38bdf8]" />
                  <span>{t.activeRoomsTitle}</span>
                </h2>
                <span className="font-mono text-xs tabular-nums text-[#4a6285] dark:text-[#a8b2d1]">
                  {studyRooms.length}
                </span>
              </div>

              {studyRooms.length === 0 ? (
                <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1] py-4">{t.emptyRooms}</p>
              ) : (
                <div className="space-y-2.5">
                  {studyRooms.map((room) => (
                    <div
                      key={room.id}
                      className="p-3.5 rounded-2xl border border-[#dbe7f7] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#FF4081]/15 text-[#D81B60] dark:text-[#FF8AB3]">
                            {room.inviteCode}
                          </span>
                          <span className="text-[11px] font-mono text-[#4a6285] dark:text-[#a8b2d1]">
                            {room.focusMinutes}m
                          </span>
                        </div>
                        <p className="text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff] truncate mt-1">
                          {room.name}
                        </p>
                        <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1] truncate">
                          {room.subject} · {room.hostName}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleEnterListedRoom(room)}
                        className="min-h-[38px] px-4 py-2 rounded-xl bg-[#FF4081] hover:bg-[#E73370] text-white text-xs font-bold shrink-0 cursor-pointer"
                      >
                        {t.joinBtn}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      ) : (
        /* ACTIVE STUDY ROOM WORKSPACE */
        <div className="space-y-5">
          {/* Invite Banner */}
          <section className="rounded-3xl border border-[#64ffda]/40 bg-white dark:bg-[#172a45] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-[#0f766e]/12 dark:bg-[#64ffda]/15 text-[#0f766e] dark:text-[#64ffda]">
                  {t.inviteCodeLabel}: {activeRoom.inviteCode}
                </span>
                <span className="text-xs text-[#4a6285] dark:text-[#a8b2d1]">
                  {activeRoom.subject}
                </span>
              </div>
              <h2 className="font-display text-xl font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                {activeRoom.name}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyInvite}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#edf4fc] dark:bg-[#0a192f] text-xs font-bold text-[#0a192f] dark:text-[#64ffda] cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{t.copyLinkBtn}</span>
              </button>

              {user?.id === activeRoom.hostUid && (
                <button
                  type="button"
                  onClick={handleCloseRoom}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-xl border border-rose-500/40 text-xs font-bold text-rose-600 dark:text-rose-300 hover:bg-rose-500/10 cursor-pointer"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>{t.closeRoomBtn}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleLeaveRoom}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] text-xs font-semibold text-[#324a6d] dark:text-[#a8b2d1] cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{t.leaveRoomBtn}</span>
              </button>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Shared Timer & Participants (7 cols) */}
            <div className="lg:col-span-7 space-y-5">
              <section className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0284c7] dark:text-[#38bdf8]">
                    <Timer className="w-4 h-4" />
                    <span>{t.sharedTimerTitle}</span>
                  </span>
                  <div className="inline-flex gap-1">
                    {[15, 25, 45].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() =>
                          updateRoomTimer(activeRoom.id, {
                            focusMinutes: m,
                            isRunning: false,
                            timerEndsAt: null,
                          })
                        }
                        className={`px-2.5 py-1 rounded-lg font-mono text-xs font-bold cursor-pointer ${
                          activeRoom.focusMinutes === m
                            ? 'bg-[#0f766e] dark:bg-[#64ffda] text-white dark:text-[#0a192f]'
                            : 'bg-[#edf4fc] dark:bg-[#0a192f] text-[#4a6285] dark:text-[#a8b2d1]'
                        }`}
                      >
                        {m}m
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-5 rounded-2xl bg-[#edf4fc] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#233554] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <span className="font-mono text-4xl sm:text-5xl font-bold tabular-nums text-[#0a192f] dark:text-[#e6f1ff]">
                    {minsDisplay}:{secsDisplay}
                  </span>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleToggleSharedTimer}
                      className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-[#FF4081] hover:bg-[#E73370] text-white text-xs font-bold cursor-pointer"
                    >
                      {activeRoom.isRunning ? (
                        <>
                          <Pause className="w-4 h-4" />
                          <span>{t.pauseSharedBtn}</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4" />
                          <span>{t.startSharedBtn}</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleResetTimer}
                      className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#172a45] text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff] cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>{t.resetSharedBtn}</span>
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleLogFocus}
                  className="w-full inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-[#0f766e]/12 dark:bg-[#64ffda]/15 text-[#0f766e] dark:text-[#64ffda] text-xs font-bold hover:opacity-90 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{t.finishLogBtn}</span>
                </button>
              </section>

              <section className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 sm:p-6 space-y-4">
                <h3 className="font-display text-base font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                  {t.participantsTitle(participants.length)}
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {participants.map((p) => (
                    <div
                      key={p.id}
                      className="p-3.5 rounded-2xl border border-[#dbe7f7] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f] flex items-center gap-3"
                    >
                      <FrogyMascot
                        mood={p.isFocusing ? 'studying' : 'happy'}
                        equippedMascot={p.equippedMascot}
                        equippedHat={p.equippedHat}
                        equippedGlasses={p.equippedGlasses}
                        equippedBackground={null}
                        size="xs"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="text-xs font-bold text-[#0a192f] dark:text-[#e6f1ff] truncate">
                            {p.name}
                          </p>
                          {p.userId === activeRoom.hostUid && (
                            <span className="px-1.5 py-0.5 rounded bg-[#FF4081]/15 text-[#D81B60] dark:text-[#FF8AB3] text-[10px] font-bold">
                              {t.hostBadge}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#4a6285] dark:text-[#a8b2d1] truncate mt-0.5">
                          {p.statusText || activeRoom.subject}
                        </p>
                        <p
                          className={`text-[10px] font-semibold mt-0.5 ${
                            p.isFocusing
                              ? 'text-[#0f766e] dark:text-[#64ffda]'
                              : 'text-[#4a6285] dark:text-[#a8b2d1]'
                          }`}
                        >
                          {p.isFocusing ? t.focusingTag : t.restingTag}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {/* Room Chat & Cheers (5 cols) */}
            <section className="lg:col-span-5 rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 flex flex-col h-[470px]">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#dbe7f7] dark:border-[#233554]">
                <h3 className="font-display text-base font-bold text-[#0a192f] dark:text-[#e6f1ff] flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#FF4081]" />
                  <span>{t.chatTitle}</span>
                </h3>
                <button
                  type="button"
                  onClick={handleSendCheer}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#FF4081]/14 text-[#D81B60] dark:text-[#FF8AB3] text-xs font-bold hover:bg-[#FF4081] hover:text-white transition-colors cursor-pointer"
                >
                  <Heart className="w-3.5 h-3.5" />
                  <span>{t.cheerQuickBtn}</span>
                </button>
              </div>

              <div className="flex-1 overflow-y-auto py-3 space-y-2.5 pr-1">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-2.5 rounded-2xl text-xs ${
                      m.kind === 'cheer'
                        ? 'bg-[#FF4081]/12 border border-[#FF4081]/30 text-[#0a192f] dark:text-[#ffe4f0]'
                        : m.kind === 'timer'
                          ? 'bg-[#0f766e]/12 dark:bg-[#64ffda]/12 text-[#0f766e] dark:text-[#64ffda]'
                          : 'bg-[#edf4fc] dark:bg-[#0a192f] text-[#0a192f] dark:text-[#e6f1ff]'
                    }`}
                  >
                    <span className="font-bold">{m.userName}: </span>
                    <span>{m.text}</span>
                  </div>
                ))}
              </div>

              <form onSubmit={handleSendChat} className="pt-3 border-t border-[#dbe7f7] dark:border-[#233554] flex gap-2">
                <input
                  type="text"
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder={t.chatPlaceholder}
                  className="flex-1 min-h-[40px] px-3 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#edf4fc] dark:bg-[#0a192f] text-xs text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none focus:border-[#64ffda]"
                />
                <button
                  type="submit"
                  className="min-h-[40px] px-3.5 rounded-xl bg-[#FF4081] hover:bg-[#E73370] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{t.sendBtn}</span>
                </button>
              </form>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
