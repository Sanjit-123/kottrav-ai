import React, { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { BellRing, Send, X, Minimize2, ArrowRight, Mic, MicOff, Volume2, VolumeX } from 'lucide-react';
import { KottravMascot } from './KottravMascot';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { apiFetch } from '../../services/api';
import { translatePhrase } from '../../utils/i18n';

interface ReminderItem {
  id: string;
  urgency: 'high' | 'medium' | 'low';
  category: string;
  title: string;
  message: string;
  actionLabel: string;
  actionPath: string;
  batchId?: string;
  batchNumber?: string;
  artisanName?: string;
  notificationId?: string;
}

interface ChatMsg {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  metrics?: { label: string; value: string }[];
  reminders?: ReminderItem[];
  canSendReminders?: boolean;
  basis?: string;
}

function getQuickPrompts(role: string, isTa: boolean): string[] {
  if (role === 'owner' || role === 'super_admin') {
    if (isTa) {
      return [
        'What are my total sales this month?',
        'What is my total profit?',
        'Why has production slowed down?',
        'Which cluster performs the best?',
      ];
    }
    return [
      'What are my total sales this month?',
      'What is my total profit?',
      'Why has production slowed down?',
      'Which cluster performs the best?',
    ];
  }
  if (['manager', 'cluster_head', 'supervisor'].includes(role)) {
    return isTa
      ? [
          'பணி நினைவூட்டல்களைக் காட்டு',
          'எந்தப் பணிகள் தாமதமாக அல்லது நிலுவையில் உள்ளன?',
          'சிறந்த கைவினைஞர்கள் யார்?',
          'தர தேர்ச்சி விகிதம் என்ன?',
        ]
      : [
          'Show task reminders',
          'Which work is delayed or pending?',
          'Who are the top artisans?',
          'What is the quality pass rate?',
        ];
  }
  if (isTa) {
    return [
      'என் பணி நினைவூட்டல்கள்',
      'எனது பணிகள் என்ன?',
      'எனது ஊதியம் எவ்வளவு?',
      'இன்றைய வருகை நிலை?',
    ];
  }
  return [
    'My task reminders',
    'What are my active tasks?',
    'How much have I earned?',
    'Did I check in today?',
  ];
}

export const AnimatedChatbot: React.FC = () => {
  const { user, preferredLanguage, hasChosenLanguage } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [nudgeDismissed, setNudgeDismissed] = useState(false);
  const [input, setInput] = useState('');
  const [context, setContext] = useState<any>({});
  const [listening, setListening] = useState(false);
  const [voiceOutput, setVoiceOutput] = useState(false);
  const recognitionRef = useRef<any>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const SpeechRecognitionImpl =
    typeof window !== 'undefined'
      ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
      : null;
  const speechSupported = Boolean(SpeechRecognitionImpl);
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const speakText = (text: string) => {
    if (!ttsSupported || !text) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = isTa ? 'ta-IN' : 'en-IN';
      utter.rate = 0.98;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore TTS errors on unsupported devices
    }
  };

  const lang = user?.languagePreference || preferredLanguage || 'en';
  const isTa = lang === 'ta';
  const hasRemindersRole = Boolean(
    user &&
      hasChosenLanguage &&
      ['manager', 'cluster_head', 'supervisor', 'artisan'].includes(user.role)
  );

  const { data: remData } = useQuery({
    queryKey: ['ai-task-reminders', user?.id, lang],
    queryFn: () =>
      apiFetch<{ summary: any; reminders: ReminderItem[] }>(`/ai/task-reminders?language=${lang}`),
    enabled: hasRemindersRole,
    refetchInterval: 20000,
  });

  const reminders = remData?.reminders || [];
  const urgentCount = remData?.summary?.urgent || 0;
  const totalReminderCount = remData?.summary?.total || 0;

  const [messages, setMessages] = useState<ChatMsg[]>([]);

  useEffect(() => {
    if (!user) {
      setMessages([]);
      setOpen(false);
      setNudgeDismissed(false);
      return;
    }
    const greeting = isTa
      ? `வணக்கம் ${user.name}! உங்கள் பணிகள், பணி நினைவூட்டல்கள், வருகை மற்றும் ஊதியம் பற்றி என்னிடம் கேளுங்கள்.`
      : `Hi ${user.name.split(' ')[0]}! Ask me anything about your ${
          user.role === 'artisan'
            ? 'task reminders, tasks, attendance, or earnings'
            : ['cluster_head', 'manager', 'supervisor'].includes(user.role)
              ? 'task reminders, cluster artisans, pending work, or quality metrics'
              : 'sales, profit, orders, inventory, or clusters'
        }.`;
    setMessages([{ id: Date.now(), role: 'assistant', text: greeting }]);
  }, [user?.id, isTa]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, open]);

  const sendReminderMut = useMutation({
    mutationFn: (payload: { batchId?: string; sendAllPending?: boolean }) =>
      apiFetch<{ sentCount: number; message: string }>('/ai/task-reminders/send', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      notify(res.message);
      qc.invalidateQueries({ queryKey: ['ai-task-reminders'] });
      setMessages((prev) => [
        ...prev,
        {
          id: Date.now(),
          role: 'assistant',
          text: res.message,
        },
      ]);
    },
    onError: (err: any) => notify(err.message || 'Unable to send reminder', 'error'),
  });

  const chatMut = useMutation({
    mutationFn: (question: string) =>
      apiFetch<any>('/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ question, language: lang, context }),
      }),
    onSuccess: (res) => {
      if (res.context) setContext(res.context);
      setMessages((prev) => [
        ...prev,
        {
          id: Date.now() + 1,
          role: 'assistant',
          text: res.answer,
          metrics: res.metrics,
          reminders: res.reminders,
          canSendReminders: res.canSendReminders,
          basis: res.calculationBasis,
        },
      ]);
      if (voiceOutput && res.answer) {
        speakText(res.answer);
      }
    },
    onError: (err: any) => {
      setMessages((prev) => [
        ...prev,
        {
          id: Date.now() + 1,
          role: 'assistant',
          text: err.message || 'Unable to process query right now.',
        },
      ]);
    },
  });

  if (!user || !hasChosenLanguage) return null;

  const isArtisan = user.role === 'artisan';
  const isClusterRole = ['manager', 'cluster_head', 'supervisor'].includes(user.role);
  const prompts = getQuickPrompts(user.role, isTa);

  const send = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || chatMut.isPending) return;
    setMessages((prev) => [...prev, { id: Date.now(), role: 'user', text: trimmed }]);
    setInput('');
    chatMut.mutate(trimmed);
  };

  const toggleVoiceInput = () => {
    if (!SpeechRecognitionImpl) {
      notify(isTa ? 'இந்த உலாவியில் குரல் உள்ளீடு ஆதரிக்கப்படவில்லை' : 'Voice recognition is not supported in this browser.', 'error');
      return;
    }
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    try {
      const recognition = new SpeechRecognitionImpl();
      recognition.lang = isTa ? 'ta-IN' : 'en-IN';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.onresult = (event: any) => {
        const transcript = event?.results?.[0]?.[0]?.transcript || '';
        setListening(false);
        if (transcript.trim()) {
          setInput(transcript.trim());
          send(transcript.trim());
        }
      };
      recognition.onerror = () => {
        setListening(false);
        notify(isTa ? 'குரல் பதிவு தோல்வியுற்றது' : 'Could not capture voice input. Try again.', 'error');
      };
      recognition.onend = () => setListening(false);
      recognitionRef.current = recognition;
      setListening(true);
      recognition.start();
    } catch {
      setListening(false);
    }
  };

  return (
    <div
      className={`no-print fixed right-4 z-50 flex flex-col items-end ${
        isArtisan ? 'bottom-20' : 'bottom-5'
      }`}
    >
      {/* Animated Chat Panel */}
      <div
        className={`mb-3 w-[calc(100vw-2rem)] max-w-[380px] origin-bottom-right overflow-hidden rounded-xl border border-[#E6DCE4] bg-white shadow-[0_18px_50px_rgba(42,31,41,0.2)] transition-all duration-200 ease-out ${
          open
            ? 'pointer-events-auto scale-100 opacity-100 translate-y-0'
            : 'pointer-events-none h-0 scale-95 opacity-0 translate-y-3 border-0 mb-0'
        }`}
      >
        {open && (
          <>
            {/* Header */}
            <div className="flex items-center justify-between bg-gradient-to-r from-[#8E2485] to-[#731B6B] px-4 py-3 text-white">
              <div className="flex items-center gap-2.5">
                <div className="relative flex h-9 w-9 items-center justify-center rounded-full bg-white/15 ring-1 ring-white/30">
                  <KottravMascot size={34} thinking={chatMut.isPending} wave={!chatMut.isPending} />
                  <span className="absolute -right-0.5 -top-0.5 flex h-2.5 w-2.5">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#4ADE80] opacity-75" />
                    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#249A57] border border-white" />
                  </span>
                </div>
                <div>
                  <p className="text-xs font-semibold tracking-tight">
                    {isTa ? 'கொற்றவ் AI உதவியாளர்' : 'Kottrav.ai Assistant'}
                  </p>
                  <p className="text-[10px] text-white/80 capitalize">
                    {isTa ? `${translatePhrase(user.role, 'ta')} • நேரடி ERP தரவு` : `${user.role.replace('_', ' ')} • Live ERP Data`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                {ttsSupported && (
                  <button
                    type="button"
                    onClick={() => {
                      if (voiceOutput) window.speechSynthesis?.cancel();
                      setVoiceOutput((v) => !v);
                    }}
                    className={`rounded-md p-1 transition-colors ${
                      voiceOutput ? 'bg-white/25 text-white' : 'text-white/80 hover:bg-white/15 hover:text-white'
                    }`}
                    title={isTa ? 'குரல் பதிலை இயக்கு/நிறுத்து' : 'Toggle voice readout'}
                    aria-label="Toggle voice readout"
                  >
                    {voiceOutput ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-md p-1 text-white/80 hover:bg-white/15 hover:text-white"
                  title="Minimize"
                >
                  <Minimize2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-md p-1 text-white/80 hover:bg-white/15 hover:text-white"
                  title="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Proactive Task Reminder Strip for Cluster Head & Artisan */}
            {hasRemindersRole && reminders.length > 0 && (
              <div className="flex items-center justify-between gap-2 border-b border-[#F2DFB6] bg-[#FDF6E9] px-3.5 py-2 text-[11px]">
                <div className="flex items-center gap-1.5 text-[#8A5A12]">
                  <BellRing className="h-3.5 w-3.5 shrink-0 text-[#D99126]" />
                  <span className="font-semibold">
                    {isTa
                      ? `${totalReminderCount} பணி நினைவூட்டல்${urgentCount > 0 ? ` (${urgentCount} அவசரம்)` : ''}`
                      : `${totalReminderCount} task reminder${totalReminderCount > 1 ? 's' : ''}${
                          urgentCount > 0 ? ` (${urgentCount} urgent)` : ''
                        }`}
                  </span>
                </div>
                {isClusterRole ? (
                  <button
                    type="button"
                    disabled={sendReminderMut.isPending}
                    onClick={() => sendReminderMut.mutate({ sendAllPending: true })}
                    className="shrink-0 rounded-full bg-[#8E2485] px-2.5 py-0.5 text-[10px] font-semibold text-white hover:bg-[#731B6B] disabled:opacity-50"
                  >
                    {sendReminderMut.isPending
                      ? isTa
                        ? 'அனுப்புகிறது...'
                        : 'Sending...'
                      : isTa
                        ? 'அனைவருக்கும் நினைவூட்டு'
                        : 'Remind All'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      navigate(reminders[0]?.actionPath || '/artisan/tasks');
                    }}
                    className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#8E2485] hover:underline"
                  >
                    {reminders[0]?.actionLabel}
                    <ArrowRight className="h-3 w-3" />
                  </button>
                )}
              </div>
            )}

            {/* Messages */}
            <div
              ref={scrollRef}
              className="max-h-[320px] min-h-[220px] space-y-2.5 overflow-y-auto bg-[#FAF7F2] p-3.5"
            >
              {messages.map((m) =>
                m.role === 'user' ? (
                  <div
                    key={m.id}
                    className="animate-chat-bubble ml-auto max-w-[85%] rounded-lg bg-[#8E2485] px-3 py-2 text-xs leading-relaxed text-white shadow-sm"
                  >
                    <p>{m.text}</p>
                  </div>
                ) : (
                  <div key={m.id} className="animate-chat-bubble flex items-start gap-2">
                    <KottravMascot size={24} wave={false} className="mt-0.5" />
                    <div className="max-w-[88%] rounded-lg border border-[#E6DCE4] bg-white px-3 py-2 text-xs leading-relaxed text-[#2A1F29] shadow-[0_1px_2px_rgba(42,31,41,0.03)]">
                      <div className="flex items-start justify-between gap-2">
                        <p>{m.text}</p>
                        {ttsSupported && (
                          <button
                            type="button"
                            onClick={() => speakText(m.text)}
                            className="mt-0.5 shrink-0 text-[#8E2485]/70 hover:text-[#8E2485]"
                            title={isTa ? 'ஒலிக்கவும்' : 'Read aloud'}
                            aria-label="Read aloud"
                          >
                            <Volume2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                      {m.metrics && m.metrics.length > 0 && (
                        <div className="mt-2 grid grid-cols-2 gap-1.5">
                          {m.metrics.map((mt, idx) => (
                            <div
                              key={idx}
                              className="rounded border border-[#EDE5EC] bg-[#FAF7F2] px-2 py-1"
                            >
                              <p className="text-[10px] text-[#746773]">{mt.label}</p>
                              <p className="text-xs font-bold text-[#2A1F29] tabular-nums">
                                {mt.value}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                      {m.reminders && m.reminders.length > 0 && (
                        <div className="mt-2 space-y-1.5">
                          {m.reminders.slice(0, 4).map((r) => (
                            <div
                              key={r.id}
                              className={`rounded-md border px-2.5 py-1.5 ${
                                r.urgency === 'high'
                                  ? 'border-[#F1C4C4] bg-[#FDECEC]/60'
                                  : 'border-[#F2DFB6] bg-[#FDF6E9]/70'
                              }`}
                            >
                              <p className="text-[11px] font-semibold text-[#2A1F29]">{r.title}</p>
                              <p className="mt-0.5 text-[10px] text-[#5A4D58]">{r.message}</p>
                              <div className="mt-1 flex items-center gap-2">
                                {isClusterRole && r.batchId ? (
                                  <button
                                    type="button"
                                    disabled={sendReminderMut.isPending}
                                    onClick={() => sendReminderMut.mutate({ batchId: r.batchId })}
                                    className="rounded bg-[#8E2485] px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-[#731B6B]"
                                  >
                                    {isTa ? 'நினைவூட்டல் அனுப்பு' : 'Send Reminder'}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpen(false);
                                      navigate(r.actionPath);
                                    }}
                                    className="font-semibold text-[10px] text-[#8E2485] hover:underline"
                                  >
                                    {r.actionLabel} →
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                          {isClusterRole && m.canSendReminders && (
                            <button
                              type="button"
                              disabled={sendReminderMut.isPending}
                              onClick={() => sendReminderMut.mutate({ sendAllPending: true })}
                              className="w-full rounded-md bg-[#8E2485] py-1.5 text-[11px] font-semibold text-white hover:bg-[#731B6B] disabled:opacity-50"
                            >
                              {sendReminderMut.isPending
                                ? isTa
                                  ? 'நினைவூட்டல்கள் அனுப்பப்படுகின்றன...'
                                  : 'Sending Reminders...'
                                : isTa
                                  ? 'நிலுவை கைவினைஞர்களுக்கு AI நினைவூட்டல் அனுப்பு'
                                  : 'Send AI Reminders to Pending Artisans'}
                            </button>
                          )}
                        </div>
                      )}
                      {m.basis && (
                        <p className="mt-1.5 text-[10px] text-[#746773]">{m.basis}</p>
                      )}
                    </div>
                  </div>
                ),
              )}

              {chatMut.isPending && (
                <div className="animate-chat-bubble flex items-center gap-2">
                  <KottravMascot size={24} thinking wave={false} />
                  <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#E6DCE4] bg-white px-3 py-2.5">
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-[#8E2485] animate-bounce"
                      style={{ animationDelay: '0ms' }}
                    />
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-[#8E2485] animate-bounce"
                      style={{ animationDelay: '150ms' }}
                    />
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-[#8E2485] animate-bounce"
                      style={{ animationDelay: '300ms' }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Quick Prompt Chips */}
            <div className="flex gap-1.5 overflow-x-auto border-t border-[#EDE5EC] bg-white px-3 py-2">
              {prompts.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => send(p)}
                  className="shrink-0 rounded-full border border-[#E5CFE3] bg-[#F7EDF6]/70 px-2.5 py-1 text-[11px] font-medium text-[#8E2485] transition-colors hover:bg-[#EFDCEE]"
                >
                  {p}
                </button>
              ))}
            </div>

            {/* Input + Voice Mic */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                send(input);
              }}
              className="flex items-center gap-1.5 border-t border-[#EDE5EC] bg-white p-2.5"
            >
              <button
                type="button"
                onClick={toggleVoiceInput}
                disabled={chatMut.isPending}
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border transition-colors ${
                  listening
                    ? 'animate-pulse border-[#C94D4D] bg-[#FDECEC] text-[#C94D4D]'
                    : 'border-[#DED3DC] bg-[#FAF7F2] text-[#8E2485] hover:bg-[#F7EDF6]'
                }`}
                title={
                  listening
                    ? isTa
                      ? 'கேட்கிறது... நிறுத்த கிளிக் செய்க'
                      : 'Listening... Click to stop'
                    : speechSupported
                      ? isTa
                        ? 'தமிழ் / ஆங்கிலத்தில் பேசவும்'
                        : `Speak (${isTa ? 'Tamil' : 'English'})`
                      : 'Voice input unavailable in browser'
                }
                aria-label="Voice input"
              >
                {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              </button>
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  listening
                    ? isTa
                      ? 'பேசுங்கள்... கேட்கிறது'
                      : 'Listening...'
                    : isTa
                      ? 'உங்கள் கேள்வியை தட்டச்சு அல்லது பேசவும்...'
                      : 'Ask or speak to Kottrav AI...'
                }
                className="h-8 flex-1 rounded-md border border-[#DED3DC] px-2.5 text-xs text-[#2A1F29]"
              />
              <button
                type="submit"
                disabled={chatMut.isPending || !input.trim()}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#8E2485] text-white transition-colors hover:bg-[#731B6B] disabled:opacity-40"
                aria-label="Send message"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </>
        )}
      </div>

      {/* Proactive Reminder Nudge Bubble above Launcher */}
      {!open && !nudgeDismissed && hasRemindersRole && totalReminderCount > 0 && (
        <div className="animate-chat-bubble mb-2 flex max-w-[260px] items-start gap-2 rounded-xl border border-[#E5CFE3] bg-white px-3 py-2 text-[11px] shadow-[0_8px_22px_rgba(42,31,41,0.12)]">
          <button
            type="button"
            onClick={() => {
              setOpen(true);
              send(isTa ? 'என் பணி நினைவூட்டல்கள்' : isClusterRole ? 'Show task reminders' : 'My task reminders');
            }}
            className="text-left leading-snug text-[#2A1F29] hover:text-[#8E2485]"
          >
            <span className="block font-semibold text-[#8E2485]">
              {isTa
                ? `${totalReminderCount} பணி நினைவூட்டல்`
                : `${totalReminderCount} Task Reminder${totalReminderCount > 1 ? 's' : ''}`}
            </span>
            <span className="line-clamp-2 text-[10px] text-[#6B5D69]">
              {reminders[0]?.title}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setNudgeDismissed(true)}
            className="mt-0.5 text-[#746773] hover:text-[#2A1F29]"
            aria-label="Dismiss reminder"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Animated Floating Launcher Button */}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`group relative flex items-center gap-2 rounded-full border border-[#7D1D75] bg-[#8E2485] py-1.5 pl-1.5 pr-3.5 text-xs font-semibold text-white shadow-[0_8px_24px_rgba(142,36,133,0.34)] transition-all duration-200 hover:bg-[#731B6B] hover:scale-[1.03] active:scale-[0.98] ${
          !open ? 'animate-kottrav-float' : ''
        }`}
        aria-label="Toggle Kottrav AI Assistant"
      >
        {!open && (
          <span className="absolute -inset-1 -z-10 rounded-full bg-[#8E2485]/25 animate-pulse" />
        )}
        <span className="relative flex h-7 w-7 items-center justify-center rounded-full bg-white/15">
          {open ? (
            <X className="h-4 w-4" />
          ) : (
            <KottravMascot size={28} wave thinking={chatMut.isPending} />
          )}
        </span>
        <span>{open ? (isTa ? 'மூடு' : 'Close') : isTa ? 'AI உதவி' : 'Ask Kottrav AI'}</span>
        {!open && hasRemindersRole && totalReminderCount > 0 && (
          <span
            className={`inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-bold text-white ${
              urgentCount > 0 ? 'bg-[#C94D4D]' : 'bg-[#D99126]'
            }`}
          >
            {totalReminderCount}
          </span>
        )}
      </button>
    </div>
  );
};
