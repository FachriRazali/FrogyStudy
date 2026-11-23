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
import { FeatureHelpButton, FeatureOnboarding } from '../components/FeatureOnboarding';
import { StudyRoom, StudyRoomMessage, StudyRoomParticipant } from '../types';
import { Badge, Button, Card, PageHeader } from '../components/ui';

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

  const [roomName, setRoomName] = useState('');
  const [subject, setSubject] = useState('');
  const [durationMins, setDurationMins] = useState(25);
  const [creating, setCreating] = useState(false);

  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);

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
      query(
        collection(db, `studyRooms/${activeRoom.id}/participants`),
        where('roomId', '==', activeRoom.id)
      ),
      (snap) => {
        const list = snap.docs.map((d) => mapStudyRoomParticipantDoc(d.data(), uid));
        list.sort((a, b) => new Date(a.joinedAt).getTime() - new Date(b.joinedAt).getTime());
        setParticipants(list);
      },
      (err) =>
        handleFirestoreError(err, OperationType.LIST, `studyRooms/${activeRoom.id}/participants`)
    );

    const unsubMessages = onSnapshot(
      query(
        collection(db, `studyRooms/${activeRoom.id}/messages`),
        where('roomId', '==', activeRoom.id)
      ),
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

  useEffect(() => {
    if (!activeRoom) return;
    const updateTick = () => {
      if (activeRoom.isRunning && activeRoom.timerEndsAt) {
        const diff = Math.max(
          0,
          Math.round((new Date(activeRoom.timerEndsAt).getTime() - Date.now()) / 1000)
        );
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
        subject: subject.trim() || 'Belajar Umum',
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
    await updateRoomParticipantStatus(
      activeRoom.id,
      statusInput || activeRoom.subject,
      nextRunning
    );
    if (!firebaseUser) {
      setMessages((prev) => [
        ...prev,
        {
          id: `msg_${Date.now()}`,
          roomId: activeRoom.id,
          userId: user?.id || 'demo',
          userName: user?.name || (language === 'id' ? 'Pelajar' : 'Scholar'),
          text: nextRunning
            ? `${t.startSharedBtn} (${activeRoom.focusMinutes}m)`
            : t.pauseSharedBtn,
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
    showToast(
      t.loggedFocusToast(activeRoom.focusMinutes),
      activeRoom.subject || activeRoom.name,
      'sage'
    );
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
      <FeatureOnboarding featureKey="focus" />
      <PageHeader
        title={t.title}
        subtitle={t.subtitle}
        action={
          <div className="flex items-center gap-2 shrink-0">
            <FeatureHelpButton featureKey="focus" />
            {!isFirebaseMode && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setAuthModalOpen(true)}
                leftIcon={<Cloud className="w-4 h-4 text-[var(--green)]" />}
              >
                {t.signInHint}
              </Button>
            )}
          </div>
        }
      />

      {!activeRoom ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Create Room */}
          <Card padding="lg" className="lg:col-span-6 space-y-4">
            <div className="flex items-center gap-2 text-[16px] font-display font-semibold text-[var(--ink)]">
              <PlusCircle className="w-5 h-5 text-[var(--green)]" />
              <h2>{t.createTitle}</h2>
            </div>

            <form onSubmit={handleCreateRoom} className="space-y-3.5">
              <div>
                <label className="block text-[13px] font-semibold text-[var(--muted)] mb-1">
                  {t.roomNameLabel}
                </label>
                <input
                  type="text"
                  required
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder={t.roomNamePlaceholder}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-[12px] border border-[var(--line)] bg-[var(--soft)] text-[14px] text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] font-semibold text-[var(--muted)] mb-1">
                    {t.subjectLabel}
                  </label>
                  <input
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder={t.subjectPlaceholder}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-[12px] border border-[var(--line)] bg-[var(--soft)] text-[14px] text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
                  />
                </div>
                <div>
                  <label className="block text-[13px] font-semibold text-[var(--muted)] mb-1">
                    {t.durationLabel}
                  </label>
                  <select
                    value={durationMins}
                    onChange={(e) => setDurationMins(Number(e.target.value))}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-[12px] border border-[var(--line)] bg-[var(--soft)] text-[14px] tabular-nums text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
                  >
                    {[15, 25, 45, 60].map((m) => (
                      <option key={m} value={m}>
                        {m} menit
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <Button type="submit" variant="primary" size="lg" fullWidth disabled={creating}>
                {creating ? t.creatingBtn : t.createBtn}
              </Button>
            </form>
          </Card>

          {/* Join by Code + Active Rooms */}
          <div className="lg:col-span-6 space-y-5">
            <Card padding="lg" className="space-y-3">
              <h2 className="font-display text-[17px] font-semibold text-[var(--ink)]">
                {t.joinTitle}
              </h2>
              <form onSubmit={handleJoinByCode} className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  required
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder={t.joinPlaceholder}
                  className="flex-1 min-h-[44px] px-3.5 py-2 rounded-[12px] border border-[var(--line)] bg-[var(--soft)] text-[14px] font-bold uppercase text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
                />
                <Button type="submit" variant="primary" size="md" disabled={joining}>
                  {joining ? t.joiningBtn : t.joinBtn}
                </Button>
              </form>
            </Card>

            <Card padding="lg" className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-[17px] font-semibold text-[var(--ink)] flex items-center gap-2">
                  <Users className="w-4 h-4 text-[var(--blue)]" />
                  <span>{t.activeRoomsTitle}</span>
                </h2>
                <Badge variant="neutral">
                  <span className="tabular-nums">{studyRooms.length}</span>
                </Badge>
              </div>

              {studyRooms.length === 0 ? (
                <p className="text-[13px] text-[var(--muted)] py-4">{t.emptyRooms}</p>
              ) : (
                <div className="divide-y divide-[var(--line)]">
                  {studyRooms.map((room) => (
                    <div
                      key={room.id}
                      className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-[12px] tabular-nums">
                          <span className="font-bold text-[var(--green-dark)]">
                            {room.inviteCode}
                          </span>
                          <span className="text-[var(--line)]">·</span>
                          <span className="text-[var(--muted)]">{room.focusMinutes}m</span>
                        </div>
                        <p className="text-[15px] font-semibold text-[var(--ink)] truncate mt-0.5">
                          {room.name}
                        </p>
                        <p className="text-[13px] text-[var(--muted)] truncate">
                          {room.subject} · {room.hostName}
                        </p>
                      </div>

                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => handleEnterListedRoom(room)}
                        className="shrink-0"
                      >
                        {t.joinBtn}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Invite Banner */}
          <Card padding="md" className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="green">
                  {t.inviteCodeLabel}: {activeRoom.inviteCode}
                </Badge>
                <span className="text-[13px] text-[var(--muted)]">{activeRoom.subject}</span>
              </div>
              <h2 className="font-display text-[20px] font-semibold text-[var(--ink)]">
                {activeRoom.name}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={handleCopyInvite}
                leftIcon={<Copy className="w-4 h-4" />}
              >
                {t.copyLinkBtn}
              </Button>

              {user?.id === activeRoom.hostUid && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleCloseRoom}
                  leftIcon={<XCircle className="w-4 h-4 text-[#DC2626]" />}
                  className="text-[#DC2626]"
                >
                  {t.closeRoomBtn}
                </Button>
              )}

              <Button
                variant="ghost"
                size="sm"
                onClick={handleLeaveRoom}
                leftIcon={<LogOut className="w-4 h-4" />}
              >
                {t.leaveRoomBtn}
              </Button>
            </div>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-7 space-y-5">
              <Card padding="lg" className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--blue)]">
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
                        className={`px-3 py-1 rounded-[10px] text-[13px] font-semibold tabular-nums cursor-pointer ${
                          activeRoom.focusMinutes === m
                            ? 'bg-[var(--ink)] text-[var(--surface)]'
                            : 'text-[var(--muted)] hover:bg-[var(--soft)]'
                        }`}
                      >
                        {m}m
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <span className="font-display text-[44px] sm:text-[52px] font-semibold tabular-nums tracking-tight text-[var(--ink)]">
                    {minsDisplay}:{secsDisplay}
                  </span>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="primary"
                      size="md"
                      onClick={handleToggleSharedTimer}
                      leftIcon={
                        activeRoom.isRunning ? (
                          <Pause className="w-4 h-4" />
                        ) : (
                          <Play className="w-4 h-4" />
                        )
                      }
                    >
                      {activeRoom.isRunning ? t.pauseSharedBtn : t.startSharedBtn}
                    </Button>
                    <Button
                      variant="secondary"
                      size="md"
                      onClick={handleResetTimer}
                      leftIcon={<RotateCcw className="w-4 h-4" />}
                    >
                      {t.resetSharedBtn}
                    </Button>
                  </div>
                </div>

                <div className="pt-3 border-t border-[var(--line)]">
                  <Button
                    variant="soft"
                    size="md"
                    fullWidth
                    onClick={handleLogFocus}
                    leftIcon={<CheckCircle2 className="w-4 h-4 text-[var(--green)]" />}
                  >
                    {t.finishLogBtn}
                  </Button>
                </div>
              </Card>

              <Card padding="lg" className="space-y-3">
                <h3 className="font-display text-[17px] font-semibold text-[var(--ink)]">
                  {t.participantsTitle(participants.length)}
                </h3>

                <div className="divide-y divide-[var(--line)]">
                  {participants.map((p) => (
                    <div
                      key={p.id}
                      className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <FrogyMascot
                          mood={p.isFocusing ? 'studying' : 'happy'}
                          equippedMascot={p.equippedMascot}
                          equippedHat={p.equippedHat}
                          equippedGlasses={p.equippedGlasses}
                          equippedBackground={null}
                          size="xs"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="text-[14px] font-semibold text-[var(--ink)] truncate">
                              {p.name}
                            </p>
                            {p.userId === activeRoom.hostUid && (
                              <span className="text-[12px] font-semibold text-[var(--pink)]">
                                · {t.hostBadge}
                              </span>
                            )}
                          </div>
                          <p className="text-[13px] text-[var(--muted)] truncate">
                            {p.statusText || activeRoom.subject}
                          </p>
                        </div>
                      </div>
                      <Badge variant={p.isFocusing ? 'green' : 'neutral'}>
                        {p.isFocusing ? t.focusingTag : t.restingTag}
                      </Badge>
                    </div>
                  ))}
                </div>
              </Card>
            </div>

            <Card padding="md" className="lg:col-span-5 flex flex-col h-[470px]">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--line)]">
                <h3 className="font-display text-[17px] font-semibold text-[var(--ink)] flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[var(--green)]" />
                  <span>{t.chatTitle}</span>
                </h3>
                <button
                  type="button"
                  onClick={handleSendCheer}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[var(--pink-light)] text-[var(--pink)] text-[12px] font-semibold hover:bg-[var(--pink)] hover:text-white transition-colors cursor-pointer"
                >
                  <Heart className="w-3.5 h-3.5" />
                  <span>{t.cheerQuickBtn}</span>
                </button>
              </div>

              <div className="flex-1 overflow-y-auto py-3 space-y-2.5 pr-1">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-3 rounded-[14px] text-[13px] ${
                      m.kind === 'cheer'
                        ? 'bg-[var(--pink-light)] border border-[var(--pink)]/30 text-[var(--ink)]'
                        : m.kind === 'timer'
                          ? 'bg-[var(--green-light)] text-[var(--green-dark)]'
                          : 'bg-[var(--soft)] text-[var(--ink)]'
                    }`}
                  >
                    <span className="font-semibold">{m.userName}: </span>
                    <span>{m.text}</span>
                  </div>
                ))}
              </div>

              <form onSubmit={handleSendChat} className="pt-3 border-t border-[var(--line)] flex gap-2">
                <input
                  type="text"
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder={t.chatPlaceholder}
                  className="flex-1 min-h-[44px] px-3.5 py-2 rounded-[12px] border border-[var(--line)] bg-[var(--soft)] text-[13px] text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  leftIcon={<Send className="w-4 h-4" />}
                >
                  {t.sendBtn}
                </Button>
              </form>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
