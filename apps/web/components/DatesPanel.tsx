'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { InteractionAction, WaveState } from '@luminova/types';
import { downloadIcs, googleCalendarUrl } from '@/lib/calendar';

/**
 * Date planner & organiser (wave 71).
 *
 * Plan virtual dates (movie nights, listening parties, cook-alongs…) and
 * real-life dates (dinners, picnics, trips), keep surprises secret until
 * you reveal them, tick off a shared organiser checklist, and arm reminders
 * that fire while Luminova is open on your device.
 */

export interface DatePlan {
  id: string;
  title: string;
  kind: 'virtual' | 'real';
  when: string; // ISO datetime
  where: string;
  notes: string;
  budget: string;
  surprise: boolean;
  revealed: boolean;
  status: 'planned' | 'done' | 'cancelled';
  createdBy: string;
  createdAt: number;
}

export interface DateTodo {
  id: string;
  text: string;
  assignee: 'me' | 'partner' | 'both';
  done: boolean;
  createdBy: string;
  createdAt: number;
}

const REMINDERS_KEY = 'luminova.dateReminders.v1';
const MAX_PLANS = 40;
const MAX_TODOS = 80;

const VIRTUAL_IDEAS = [
  '🎬 Movie marathon',
  '🎵 Listening party',
  '🎮 Game night',
  '🍝 Cook-along dinner',
  '📸 Snap session',
  '🎤 Karaoke in the studio',
  '🌍 Surf the web together',
  '📚 Read the same chapter',
];

const REAL_IDEAS = [
  '☕ Coffee & sunset walk',
  '🧺 Picnic by the lake',
  '🍽️ Fancy dinner',
  '🎡 Fairground evening',
  '🚗 Drive & our playlist',
  '🎤 Karaoke night out',
  '🏖️ Beach day',
  '🎨 Pottery together',
  '🛍️ Shopping & ice cream',
  '🌌 Stargazing picnic',
];

function countdownLabel(whenIso: string, now: number): string {
  const target = new Date(whenIso).getTime();
  if (!Number.isFinite(target)) return '';
  const diff = target - now;
  if (diff <= 0) return '💌 It is time!';
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (days >= 2) return `in ${days} days`;
  if (days === 1) return 'tomorrow';
  if (hours >= 1) return `in ${hours}h ${minutes % 60}m`;
  return `in ${Math.max(1, minutes)} min`;
}

function formatWhen(whenIso: string): string {
  const date = new Date(whenIso);
  if (Number.isNaN(date.getTime())) return whenIso;
  return date.toLocaleString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function readReminders(): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem(REMINDERS_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeReminders(value: Record<string, boolean>) {
  try {
    window.localStorage.setItem(REMINDERS_KEY, JSON.stringify(value));
  } catch {
    /* storage blocked: reminders still work this session via state */
  }
}

export function DatesPanel({
  wave,
  userId,
  partnerId,
  partnerName,
  onUpdate,
  onAction,
}: {
  wave: WaveState | null;
  userId: string;
  partnerId?: string | null;
  partnerName?: string | null;
  onUpdate: (patch: Record<string, unknown>) => void;
  onAction: (action: InteractionAction) => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [armed, setArmed] = useState<Record<string, boolean>>({});
  const [reminderHit, setReminderHit] = useState<DatePlan | null>(null);

  // Plan form
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<'virtual' | 'real'>('virtual');
  const [when, setWhen] = useState('');
  const [where, setWhere] = useState('');
  const [budget, setBudget] = useState('');
  const [notes, setNotes] = useState('');
  const [surprise, setSurprise] = useState(false);

  // Organiser
  const [todoText, setTodoText] = useState('');
  const [todoAssignee, setTodoAssignee] = useState<'me' | 'partner' | 'both'>('both');

  useEffect(() => {
    setArmed(readReminders());
    const timer = window.setInterval(() => setNow(Date.now()), 20_000);
    return () => window.clearInterval(timer);
  }, []);

  // Merge reminders armed on the partner's device / other browser from the
  // shared wave state, so server-scheduled pushes cover both of you.
  const serverRemindersRaw = wave?.state?.reminders;
  useEffect(() => {
    if (!serverRemindersRaw || typeof serverRemindersRaw !== 'object') return;
    const server = serverRemindersRaw as Record<string, unknown>;
    const serverOn = Object.keys(server).filter((id) => server[id] === true);
    if (!serverOn.length) return;
    setArmed((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const id of serverOn) {
        if (next[id] !== true) {
          next[id] = true;
          changed = true;
        }
      }
      if (!changed) return prev;
      writeReminders(next);
      return next;
    });
  }, [serverRemindersRaw]);

  const plans = useMemo<DatePlan[]>(() => {
    const raw = wave?.state?.plans;
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (entry): entry is DatePlan =>
        Boolean(entry) && typeof entry === 'object' && typeof (entry as DatePlan).id === 'string',
    );
  }, [wave]);

  const todos = useMemo<DateTodo[]>(() => {
    const raw = wave?.state?.todos;
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (entry): entry is DateTodo =>
        Boolean(entry) && typeof entry === 'object' && typeof (entry as DateTodo).id === 'string',
    );
  }, [wave]);

  const save = useCallback(
    (nextPlans: DatePlan[], nextTodos: DateTodo[]) => {
      onUpdate({
        plans: nextPlans.slice(0, MAX_PLANS),
        todos: nextTodos.slice(0, MAX_TODOS),
      });
    },
    [onUpdate],
  );

  const isLockedSurprise = useCallback(
    (plan: DatePlan) =>
      plan.surprise && !plan.revealed && plan.createdBy !== userId && now < new Date(plan.when).getTime(),
    [now, userId],
  );

  const sortedPlans = useMemo(() => {
    const rank = (plan: DatePlan) => (plan.status === 'planned' ? 0 : plan.status === 'done' ? 1 : 2);
    return [...plans].sort((a, b) => {
      const rankDiff = rank(a) - rank(b);
      if (rankDiff !== 0) return rankDiff;
      const timeA = new Date(a.when).getTime() || 0;
      const timeB = new Date(b.when).getTime() || 0;
      return a.status === 'planned' ? timeA - timeB : timeB - timeA;
    });
  }, [plans]);

  const nextPlan = useMemo(
    () =>
      sortedPlans.find(
        (plan) => plan.status === 'planned' && new Date(plan.when).getTime() >= now - 60_000,
      ) ?? null,
    [now, sortedPlans],
  );

  // ------------------------------------------------------------- reminders --
  const timersRef = useRef<number[]>([]);
  useEffect(() => {
    timersRef.current.forEach((timer) => window.clearTimeout(timer));
    timersRef.current = [];
    plans.forEach((plan) => {
      if (!armed[plan.id] || plan.status !== 'planned') return;
      const delay = new Date(plan.when).getTime() - Date.now();
      if (delay <= 0 || delay > 2_147_483_000) return;
      const timer = window.setTimeout(() => {
        setReminderHit(plan);
        try {
          if ('Notification' in window && Notification.permission === 'granted') {
            new Notification('💘 Your date is here', {
              body: `${plan.title} · ${formatWhen(plan.when)}`,
              tag: `luminova-date-${plan.id}`,
            });
          }
        } catch {
          /* in-app banner still shows */
        }
        setArmed((prev) => {
          const next = { ...prev, [plan.id]: false };
          writeReminders(next);
          return next;
        });
      }, delay);
      timersRef.current.push(timer);
    });
    return () => {
      timersRef.current.forEach((timer) => window.clearTimeout(timer));
      timersRef.current = [];
    };
  }, [armed, plans]);

  const toggleReminder = useCallback(
    (plan: DatePlan) => {
      const next = { ...armed, [plan.id]: !armed[plan.id] };
      setArmed(next);
      writeReminders(next);
      // Persist on the server so the background scheduler can push even when
      // the app is closed.
      onUpdate({ reminders: next });
      if (!armed[plan.id] && 'Notification' in window && Notification.permission === 'default') {
        void Notification.requestPermission().catch(() => undefined);
      }
    },
    [armed, onUpdate],
  );

  const calendarEvent = useCallback(
    (plan: DatePlan) => ({
      id: plan.id,
      title: `${plan.kind === 'virtual' ? '🌐' : '📍'} ${plan.title}`,
      when: plan.when,
      where: plan.where,
      notes: plan.notes,
      budget: plan.budget,
      kindLabel: plan.kind === 'virtual' ? 'Virtual date planned on Luminova Love 💞' : 'Real-life date planned on Luminova Love 💞',
      durationMinutes: plan.kind === 'virtual' ? 120 : 150,
    }),
    [],
  );

  // ----------------------------------------------------------------- plans --
  const createPlan = useCallback(() => {
    const cleanTitle = title.trim();
    if (!cleanTitle || !when) return;
    const plan: DatePlan = {
      id: `plan-${Date.now().toString(36)}`,
      title: cleanTitle.slice(0, 80),
      kind,
      when: new Date(when).toISOString(),
      where: where.trim().slice(0, 120),
      notes: notes.trim().slice(0, 300),
      budget: budget.trim().slice(0, 40),
      surprise,
      revealed: false,
      status: 'planned',
      createdBy: userId,
      createdAt: Date.now(),
    };
    save([plan, ...plans], todos);
    setTitle('');
    setWhere('');
    setBudget('');
    setNotes('');
    setSurprise(false);
    onAction('HEART_EMOJI');
  }, [budget, kind, notes, onAction, plans, save, surprise, title, todos, userId, when, where]);

  const patchPlan = useCallback(
    (id: string, patch: Partial<DatePlan>) => {
      save(plans.map((plan) => (plan.id === id ? { ...plan, ...patch } : plan)), todos);
    },
    [plans, save, todos],
  );

  const deletePlan = useCallback(
    (id: string) => {
      save(plans.filter((plan) => plan.id !== id), todos);
    },
    [plans, save, todos],
  );

  // ----------------------------------------------------------------- todos --
  const addTodo = useCallback(() => {
    const text = todoText.trim();
    if (!text) return;
    const todo: DateTodo = {
      id: `todo-${Date.now().toString(36)}`,
      text: text.slice(0, 120),
      assignee: todoAssignee,
      done: false,
      createdBy: userId,
      createdAt: Date.now(),
    };
    save(plans, [todo, ...todos]);
    setTodoText('');
    onAction('TAP');
  }, [onAction, plans, save, todoAssignee, todoText, todos, userId]);

  const toggleTodo = useCallback(
    (id: string) => {
      save(plans, todos.map((todo) => (todo.id === id ? { ...todo, done: !todo.done } : todo)));
    },
    [plans, save, todos],
  );

  const deleteTodo = useCallback(
    (id: string) => {
      save(plans, todos.filter((todo) => todo.id !== id));
    },
    [plans, save, todos],
  );

  const doneCount = todos.filter((todo) => todo.done).length;
  const upcomingCount = plans.filter((plan) => plan.status === 'planned').length;
  const surpriseCount = plans.filter((plan) => plan.surprise && plan.status === 'planned').length;
  const partnerLabel = partnerName ?? 'your partner';
  const assigneeLabel = (todo: DateTodo) =>
    todo.assignee === 'me' ? 'You' : todo.assignee === 'partner' ? partnerLabel : 'Both of you';

  const applyIdea = (idea: string, ideaKind: 'virtual' | 'real') => {
    setTitle(idea.replace(/^\S+\s/, ''));
    setKind(ideaKind);
  };

  return (
    <div className="space-y-4">
      <div>
        <p className="font-hand text-2xl leading-none text-[#ffd6de]">make it a night to remember</p>
        <h2 className="mt-1.5 font-heading text-2xl font-bold sm:text-3xl">
          Dates &amp; <span className="gradient-text">Surprise</span>
        </h2>
        <p className="mt-1 max-w-xl text-sm text-white/55">
          Virtual movie nights or real dinners across the distance — plan them together, keep surprises secret until
          the reveal, and organise every little thing in one shared list.
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Date planner summary">
          <span className="rounded-full border border-pink-300/25 bg-pink-400/10 px-2.5 py-1 text-[11px] font-medium text-pink-100/90">
            💘 {upcomingCount} upcoming {upcomingCount === 1 ? 'date' : 'dates'}
          </span>
          {nextPlan && (
            <span className="rounded-full border border-[#1d7aff]/30 bg-[#1d7aff]/10 px-2.5 py-1 text-[11px] font-medium text-white/80">
              ⏳ next {countdownLabel(nextPlan.when, now)}
            </span>
          )}
          {surpriseCount > 0 && (
            <span className="rounded-full border border-amber-200/25 bg-amber-300/10 px-2.5 py-1 text-[11px] font-medium text-amber-100/85">
              🎁 {surpriseCount} {surpriseCount === 1 ? 'surprise' : 'surprises'} in the works
            </span>
          )}
          <span className="rounded-full border border-emerald-300/25 bg-emerald-400/10 px-2.5 py-1 text-[11px] font-medium text-emerald-100/85">
            ✅ {doneCount}/{todos.length} organiser {todos.length === 1 ? 'item' : 'items'} done
          </span>
        </div>
      </div>

      {/* Sketch CTA cards: Plan a Date / Plan a Surprise */}
      <div className="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => {
            setSurprise(false);
            document.getElementById('dates-plan-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
          className="group relative overflow-hidden rounded-3xl border border-[#1d7aff]/40 bg-gradient-to-br from-[#1d7aff]/30 via-[#1e40af]/20 to-[#061a3d] p-4 text-left transition active:scale-[0.98]"
        >
          <span className="pointer-events-none absolute -right-4 -top-6 text-7xl opacity-20 transition group-hover:scale-110" aria-hidden="true">💘</span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-white/75">
            Together
          </span>
          <span className="mt-3 block font-heading text-xl font-bold text-white">Plan a Date</span>
          <span className="mt-1 block text-xs leading-relaxed text-white/65">
            Pick a night, a place and a dreamy idea — it appears on both of your calendars.
          </span>
          <span className="mt-3 inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-[11px] font-bold text-[#0a2350]">
            Start planning <span aria-hidden="true">→</span>
          </span>
        </button>
        <button
          type="button"
          onClick={() => {
            setSurprise(true);
            document.getElementById('dates-plan-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
          className="group relative overflow-hidden rounded-3xl border border-[#ff2d55]/40 bg-gradient-to-br from-[#ff2d55]/35 via-[#e11d48]/20 to-[#061a3d] p-4 text-left transition active:scale-[0.98]"
        >
          <span className="pointer-events-none absolute -right-4 -top-6 text-7xl opacity-20 transition group-hover:scale-110" aria-hidden="true">🎁</span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-white/75">
            Keep it secret
          </span>
          <span className="mt-3 block font-heading text-xl font-bold text-white">Plan a Surprise</span>
          <span className="mt-1 block text-xs leading-relaxed text-white/65">
            Hide the details until the moment arrives — they only see “a surprise is coming”.
          </span>
          <span className="mt-3 inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-[11px] font-bold text-[#8a1028]">
            Create surprise <span aria-hidden="true">→</span>
          </span>
        </button>
      </div>

      <AnimatePresence>
        {reminderHit && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#1d7aff]/50 bg-gradient-to-r from-[#ff2d55]/30 to-[#1d7aff]/20 px-4 py-3"
            role="alert"
          >
            <p className="text-sm text-white">
              💘 <strong>{reminderHit.title}</strong> is today · {formatWhen(reminderHit.when)}
              {reminderHit.where ? ` · ${reminderHit.where}` : ''}
            </p>
            <button type="button" className="btn-primary px-3 py-1.5 text-xs" onClick={() => setReminderHit(null)}>
              Lovely! 💖
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Next date hero */}
      {nextPlan && (
        <motion.div
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          className="relative overflow-hidden rounded-3xl border border-[#1d7aff]/35 bg-gradient-to-br from-[#ff2d55]/25 via-[#1d7aff]/15 to-[#1e40af]/20 p-5"
        >
          <motion.span
            className="pointer-events-none absolute -right-2 -top-4 text-7xl opacity-25"
            animate={{ rotate: [0, 8, -6, 0], y: [0, -6, 0] }}
            transition={{ duration: 6, repeat: Infinity }}
            aria-hidden="true"
          >
            💝
          </motion.span>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-pink-100/70">Next date · {countdownLabel(nextPlan.when, now)}</p>
          {isLockedSurprise(nextPlan) ? (
            <>
              <p className="mt-1 font-heading text-xl font-bold">A surprise is coming 🔒💝</p>
              <p className="mt-1 text-sm text-white/70">
                {partnerLabel} planned something special for {formatWhen(nextPlan.when)}. No peeking — it reveals itself
                when the moment arrives (or when they choose).
              </p>
            </>
          ) : (
            <>
              <p className="mt-1 font-heading text-xl font-bold">
                {nextPlan.kind === 'virtual' ? '🌐' : '📍'} {nextPlan.title}
              </p>
              <p className="mt-1 text-sm text-white/70">
                {formatWhen(nextPlan.when)}
                {nextPlan.where ? ` · ${nextPlan.where}` : ''}
                {nextPlan.budget ? ` · 💰 ${nextPlan.budget}` : ''}
              </p>
            </>
          )}
        </motion.div>
      )}

      {/* Plan a date */}
      <section
        id="dates-plan-form"
        className="scroll-mt-24 rounded-3xl border border-white/10 bg-white/[0.04] p-4"
        aria-label="Plan a date"
      >
        <h3 className="mb-2.5 text-sm font-semibold">💘 Plan a date</h3>
        <div className="mb-2 flex flex-wrap gap-1.5" aria-label="Virtual date ideas">
          {VIRTUAL_IDEAS.map((idea) => (
            <button
              key={idea}
              type="button"
              className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-white/70 transition hover:bg-white/10 hover:text-white"
              onClick={() => applyIdea(idea, 'virtual')}
            >
              {idea}
            </button>
          ))}
        </div>
        <div className="mb-3 flex flex-wrap gap-1.5" aria-label="Real-life date ideas">
          {REAL_IDEAS.map((idea) => (
            <button
              key={idea}
              type="button"
              className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-white/70 transition hover:bg-white/10 hover:text-white"
              onClick={() => applyIdea(idea, 'real')}
            >
              {idea}
            </button>
          ))}
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-full border border-white/10 bg-black/25 p-0.5" role="radiogroup" aria-label="Date kind">
              {(
                [
                  { id: 'virtual', label: '🌐 Virtual (here)' },
                  { id: 'real', label: '📍 Real life' },
                ] as const
              ).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={kind === option.id}
                  onClick={() => setKind(option.id)}
                  className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                    kind === option.id
                      ? 'bg-gradient-to-r from-[#ff2d55] to-[#1d7aff] text-white'
                      : 'text-white/55 hover:text-white'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <label className="flex cursor-pointer items-center gap-1.5 text-xs text-white/70">
              <input
                type="checkbox"
                checked={surprise}
                onChange={(event) => setSurprise(event.target.checked)}
                className="h-4 w-4 accent-pink-500"
              />
              💝 Keep it a surprise
            </label>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <input
              className="input h-10 py-2 text-sm"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder={kind === 'virtual' ? 'e.g. Movie marathon + popcorn' : 'e.g. Dinner at the lakeside place'}
              maxLength={80}
              aria-label="Date title"
            />
            <input
              type="datetime-local"
              className="input h-10 py-2 text-sm"
              value={when}
              onChange={(event) => setWhen(event.target.value)}
              aria-label="Date and time"
            />
            <input
              className="input h-10 py-2 text-sm"
              value={where}
              onChange={(event) => setWhere(event.target.value)}
              placeholder={kind === 'virtual' ? 'Where/link (e.g. Movie night tab)' : 'Place (e.g. Café Luna, by the pier)'}
              maxLength={120}
              aria-label="Place or link"
            />
            <input
              className="input h-10 py-2 text-sm"
              value={budget}
              onChange={(event) => setBudget(event.target.value)}
              placeholder="Budget (optional, e.g. $30)"
              maxLength={40}
              aria-label="Budget"
            />
          </div>
          <textarea
            className="input min-h-[64px] w-full resize-y py-2 text-sm"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Little details — what to wear, what to bring, secret plans inside the plan…"
            maxLength={300}
            aria-label="Date notes"
          />
          <button
            type="button"
            className="btn-primary w-full px-4 py-2.5 text-sm sm:w-auto"
            onClick={createPlan}
            disabled={!title.trim() || !when}
          >
            💘 Plan it{surprise ? ' (secretly)' : ''}
          </button>
          {!title.trim() || !when ? (
            <p className="text-[11px] text-white/35">Add a title and a date/time to plan it.</p>
          ) : null}
        </div>
      </section>

      {/* Plans list */}
      <section className="space-y-2" aria-label="Our dates">
        <h3 className="text-sm font-semibold">
          📅 Our dates <span className="font-normal text-white/40">· {plans.filter((plan) => plan.status === 'planned').length} upcoming</span>
        </h3>
        {sortedPlans.length === 0 && (
          <p className="rounded-2xl border border-dashed border-white/15 px-4 py-6 text-center text-sm text-white/45">
            Nothing planned yet 💭 — pick an idea above or dream up your own. First dates make the best traditions.
          </p>
        )}
        <AnimatePresence initial={false}>
          {sortedPlans.map((plan) => {
            const locked = isLockedSurprise(plan);
            const mine = plan.createdBy === userId;
            const past = new Date(plan.when).getTime() < now && plan.status === 'planned';
            return (
              <motion.article
                key={plan.id}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97 }}
                className={`rounded-2xl border p-3.5 ${
                  plan.status === 'cancelled'
                    ? 'border-white/[0.06] bg-white/[0.02] opacity-55'
                    : plan.status === 'done'
                      ? 'border-emerald-300/20 bg-emerald-400/[0.06]'
                      : 'border-white/10 bg-white/[0.04]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                      <span aria-hidden="true">{plan.kind === 'virtual' ? '🌐' : '📍'}</span>
                      {locked ? (
                        <span>🔒 A surprise from {partnerLabel}</span>
                      ) : (
                        <span className={plan.status === 'done' ? 'line-through decoration-emerald-300/60' : ''}>{plan.title}</span>
                      )}
                      {plan.surprise && !locked && <span className="rounded-full bg-[#1d7aff]/20 px-2 py-0.5 text-[10px] font-bold text-pink-100">💝 surprise</span>}
                      {plan.status === 'done' && <span className="rounded-full bg-emerald-400/20 px-2 py-0.5 text-[10px] font-bold text-emerald-100">done ✓</span>}
                      {plan.status === 'cancelled' && <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-white/60">cancelled</span>}
                    </p>
                    <p className="mt-0.5 text-xs text-white/55">
                      {formatWhen(plan.when)}
                      {plan.status === 'planned' ? ` · ${countdownLabel(plan.when, now)}` : ''}
                      {!locked && plan.where ? ` · ${plan.where}` : ''}
                      {!locked && plan.budget ? ` · 💰 ${plan.budget}` : ''}
                    </p>
                    {!locked && plan.notes && <p className="mt-1 text-xs leading-snug text-white/60">{plan.notes}</p>}
                    {locked && (
                      <p className="mt-1 text-xs text-white/50">
                        Details stay hidden until {partnerLabel} reveals it — or until {formatWhen(plan.when)} arrives.
                      </p>
                    )}
                    <p className="mt-1 text-[10px] text-white/35">
                      Planned by {mine ? 'you' : partnerLabel}
                      {past ? ' · this moment has arrived 💘' : ''}
                    </p>
                  </div>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {plan.surprise && locked && mine && (
                    <button
                      type="button"
                      className="btn-primary px-3 py-1.5 text-xs"
                      onClick={() => {
                        patchPlan(plan.id, { revealed: true });
                        onAction('HEART_EMOJI');
                      }}
                    >
                      💝 Reveal the surprise
                    </button>
                  )}
                  {plan.status === 'planned' && (
                    <>
                      <button
                        type="button"
                        aria-pressed={Boolean(armed[plan.id])}
                        onClick={() => toggleReminder(plan)}
                        className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                          armed[plan.id]
                            ? 'bg-gradient-to-r from-[#ff2d55] to-[#1d7aff] text-white'
                            : 'border border-white/10 bg-white/5 text-white/70 hover:bg-white/10'
                        }`}
                        title="Remind me on this device when the date arrives"
                      >
                        ⏰ {armed[plan.id] ? 'Reminder on' : 'Remind me'}
                      </button>
                      <button
                        type="button"
                        className="btn-ghost px-3 py-1.5 text-xs"
                        onClick={() => {
                          const event = calendarEvent(plan);
                          window.open(googleCalendarUrl(event), '_blank', 'noopener,noreferrer');
                          onAction('TAP');
                        }}
                        title="Add this date to Google Calendar"
                      >
                        📆 Google Calendar
                      </button>
                      <button
                        type="button"
                        className="btn-ghost px-3 py-1.5 text-xs"
                        onClick={() => {
                          downloadIcs(calendarEvent(plan));
                          onAction('TAP');
                        }}
                        title="Download an .ics file for Apple Calendar, Outlook or your phone calendar"
                      >
                        ⬇️ .ics
                      </button>
                      <button
                        type="button"
                        className="btn-ghost px-3 py-1.5 text-xs"
                        onClick={() => patchPlan(plan.id, { status: 'done' })}
                      >
                        ✓ We did it
                      </button>
                      <button
                        type="button"
                        className="btn-ghost px-3 py-1.5 text-xs"
                        onClick={() => patchPlan(plan.id, { status: 'cancelled' })}
                      >
                        Cancel
                      </button>
                    </>
                  )}
                  {plan.status !== 'planned' && (
                    <button
                      type="button"
                      className="btn-ghost px-3 py-1.5 text-xs"
                      onClick={() => patchPlan(plan.id, { status: 'planned', revealed: false })}
                    >
                      ↩️ Reopen
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-ghost px-3 py-1.5 text-xs text-rose-200/80"
                    onClick={() => deletePlan(plan.id)}
                    aria-label={`Delete ${locked ? 'surprise date' : plan.title}`}
                  >
                    🗑 Delete
                  </button>
                </div>
              </motion.article>
            );
          })}
        </AnimatePresence>
      </section>

      {/* Organiser checklist */}
      <section className="rounded-3xl border border-white/10 bg-white/[0.04] p-4" aria-label="Organiser checklist">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">✅ Organise together</h3>
          <span className="text-[11px] text-white/45">
            {doneCount}/{todos.length} done
          </span>
        </div>
        <div className="mb-2.5 h-2 overflow-hidden rounded-full bg-white/10">
          <motion.div
            className="h-full bg-gradient-to-r from-emerald-300 to-pink-300"
            animate={{ width: `${todos.length ? (doneCount / todos.length) * 100 : 0}%` }}
            transition={{ duration: 0.4 }}
          />
        </div>
        <form
          className="mb-2 flex flex-col gap-2 sm:flex-row"
          onSubmit={(event) => {
            event.preventDefault();
            addTodo();
          }}
        >
          <input
            className="input h-10 min-w-0 flex-1 py-2 text-sm"
            value={todoText}
            onChange={(event) => setTodoText(event.target.value)}
            placeholder="Book the restaurant, pack the picnic blanket…"
            maxLength={120}
            aria-label="New organiser item"
          />
          <select
            className="input h-10 w-full py-2 text-sm sm:w-[170px]"
            value={todoAssignee}
            onChange={(event) => setTodoAssignee(event.target.value as 'me' | 'partner' | 'both')}
            aria-label="Who is doing this"
          >
            <option value="both">👩‍❤️‍👨 Both of us</option>
            <option value="me">🙋 Just me</option>
            <option value="partner">💁 {partnerName ?? 'Partner'}</option>
          </select>
          <button type="submit" className="btn-primary flex-none px-4 py-2 text-sm" disabled={!todoText.trim()}>
            Add
          </button>
        </form>
        {todos.length === 0 ? (
          <p className="py-3 text-center text-xs text-white/40">
            No organiser items yet — add the little things (bookings, packing, gifts) so nothing is forgotten.
          </p>
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            <AnimatePresence initial={false}>
              {todos.map((todo) => (
                <motion.li
                  key={todo.id}
                  layout
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="flex items-center gap-2.5 py-2"
                >
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={todo.done}
                    aria-label={`Mark ${todo.text} ${todo.done ? 'not done' : 'done'}`}
                    onClick={() => toggleTodo(todo.id)}
                    className={`grid h-6 w-6 flex-none place-items-center rounded-full border text-[11px] transition ${
                      todo.done
                        ? 'border-emerald-300 bg-emerald-400/80 text-emerald-950'
                        : 'border-white/25 bg-white/5 text-transparent hover:border-emerald-300/60'
                    }`}
                  >
                    ✓
                  </button>
                  <span className={`min-w-0 flex-1 text-sm ${todo.done ? 'text-white/40 line-through' : 'text-white/85'}`}>
                    {todo.text}
                  </span>
                  <span className="flex-none rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] font-semibold text-white/55">
                    {assigneeLabel(todo)}
                  </span>
                  <button
                    type="button"
                    onClick={() => deleteTodo(todo.id)}
                    aria-label={`Delete ${todo.text}`}
                    className="flex-none rounded-full px-1.5 py-0.5 text-xs text-white/40 transition hover:bg-white/10 hover:text-rose-200"
                  >
                    ✕
                  </button>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        )}
        <p className="mt-2 text-[11px] leading-relaxed text-white/35">
          ⏰ Reminders are scheduled on Luminova&apos;s server and sent as push notifications — they still arrive when
          the app is closed. Enable notifications (🔔) on each device to get them as system alerts; while Luminova is
          open you also get an in-app banner. Export any date to Google Calendar or .ics above.
        </p>
      </section>

      {partnerId ? null : (
        <p className="text-center text-xs text-white/40">Invite {partnerLabel} to the room and plans appear for both of you instantly.</p>
      )}
    </div>
  );
}
