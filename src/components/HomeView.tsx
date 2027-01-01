import { useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Check,
  Pause,
  Play,
  Plus,
  RotateCcw,
} from "lucide-react";
import type { ActiveScreen, StudyTask } from "../types";
import {
  formatDueLabel,
  formatPriorityLabel,
  getTodayString,
  isCompletedThisWeek,
  isDueToday,
  isOverdue,
} from "../utils/dateAndStorage";

interface HomeViewProps {
  tasks: StudyTask[];
  minutesToday: number;
  timerDurationMinutes: number;
  timerSecondsLeft: number;
  timerRunning: boolean;
  onSelectTimerDuration: (minutes: number) => void;
  onToggleTimer: () => void;
  onResetTimer: () => void;
  onLogElapsedMinutes: () => void;
  onToggleTask: (id: string) => void;
  onOpenNewTask: () => void;
  onNavigate: (screen: ActiveScreen) => void;
}

const TIMER_PRESETS = [15, 25, 45];

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function formatClock(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function HomeView({
  tasks,
  minutesToday,
  timerDurationMinutes,
  timerSecondsLeft,
  timerRunning,
  onSelectTimerDuration,
  onToggleTimer,
  onResetTimer,
  onLogElapsedMinutes,
  onToggleTask,
  onOpenNewTask,
  onNavigate,
}: HomeViewProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const today = getTodayString();
  const formattedToday = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  const dueTodayCount = tasks.filter((t) => !t.completed && isDueToday(t, today)).length;
  const overdueCount = tasks.filter((t) => isOverdue(t, today)).length;
  const doneThisWeekCount = tasks.filter((t) => isCompletedThisWeek(t)).length;

  const nextTasks = [...tasks]
    .filter((t) => !t.completed)
    .sort((a, b) => {
      const aDate = a.dueDate || "9999-99-99";
      const bDate = b.dueDate || "9999-99-99";
      if (aDate !== bDate) return aDate.localeCompare(bDate);
      const priorityRank = { high: 0, medium: 1, low: 2 };
      return priorityRank[a.priority] - priorityRank[b.priority];
    })
    .slice(0, 4);

  const elapsedSeconds = timerDurationMinutes * 60 - timerSecondsLeft;
  const canLogEarly = !timerRunning && elapsedSeconds >= 60;

  return (
    <div className="space-y-8">
      {/* Balanced 2-Column Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-between rounded-2xl bg-surface border border-line p-7 sm:p-9">
          <div className="space-y-4">
            <p className="text-base font-medium text-ink-muted">{formattedToday}</p>
            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-ink leading-[1.15]">
              {getGreeting()}. One calm step at a time.
            </h1>
            <p className="text-lg sm:text-xl text-ink-muted leading-relaxed max-w-[54ch]">
              {overdueCount > 0
                ? `You have ${overdueCount} overdue ${overdueCount === 1 ? "task" : "tasks"} and ${dueTodayCount} due today. Pick one small place to start.`
                : dueTodayCount > 0
                  ? `You have ${dueTodayCount} ${dueTodayCount === 1 ? "task" : "tasks"} scheduled for today. Take them in any order that feels manageable.`
                  : "Your day is wide open. Add a study goal or ask the helper to plan your next session."}
            </p>
          </div>

          <div className="flex flex-wrap gap-3 pt-8">
            <button
              type="button"
              onClick={onOpenNewTask}
              className="inline-flex items-center justify-center gap-2.5 min-h-[56px] px-7 rounded-xl bg-brand hover:bg-brand-hover text-white text-lg font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/30"
            >
              <Plus className="w-5 h-5" />
              Add a Task
            </button>
            <button
              type="button"
              onClick={() => onNavigate("helper")}
              className="inline-flex items-center justify-center gap-2.5 min-h-[56px] px-7 rounded-xl bg-surface-soft hover:bg-surface-hover text-ink text-lg font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/25"
            >
              Ask the Helper
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl overflow-hidden border border-line bg-surface-soft min-h-[240px]">
          {!heroImgFailed ? (
            <img
              src="/src/assets/images/home_study_desk_1798776015732.jpg"
              alt="A calm sunlit study desk with an open notebook, pen, and warm mug beside a window"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(true)}
              className="w-full h-full object-cover lg:h-full"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-3 p-8 text-center bg-gradient-to-br from-[#d9eaf8] via-[#edf4fb] to-[#c7dff4]">
              <BookOpen className="w-12 h-12 text-brand" />
              <p className="text-lg font-semibold text-ink">A quiet place to focus</p>
            </div>
          )}
        </div>
      </section>

      {/* Full-Width 3-Column Summary Strip */}
      <section aria-label="Today's summary" className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="rounded-2xl bg-surface border border-line px-7 py-6">
          <p className="text-base font-medium text-ink-muted">Due Today</p>
          <p className="mt-2 text-4xl font-bold text-ink tabular-nums">{dueTodayCount}</p>
          <p className="mt-1 text-base text-ink-muted">
            {overdueCount > 0 ? `${overdueCount} overdue to catch up on` : "All caught up on past days"}
          </p>
        </div>
        <div className="rounded-2xl bg-surface border border-line px-7 py-6">
          <p className="text-base font-medium text-ink-muted">Done This Week</p>
          <p className="mt-2 text-4xl font-bold text-done tabular-nums">{doneThisWeekCount}</p>
          <p className="mt-1 text-base text-ink-muted">Completed in the last 7 days</p>
        </div>
        <div className="rounded-2xl bg-surface border border-line px-7 py-6">
          <p className="text-base font-medium text-ink-muted">Focused Today</p>
          <p className="mt-2 text-4xl font-bold text-brand tabular-nums">
            {minutesToday} <span className="text-2xl font-semibold">min</span>
          </p>
          <p className="mt-1 text-base text-ink-muted">Saved from your focus timer</p>
        </div>
      </section>

      {/* Main Split: Up Next & Calm Focus Timer */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 rounded-2xl bg-surface border border-line overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-4 px-7 py-5 border-b border-line">
            <h2 className="text-2xl font-semibold text-ink">Up Next</h2>
            <button
              type="button"
              onClick={() => onNavigate("tasks")}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl text-base font-semibold text-brand hover:bg-surface-soft transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/25"
            >
              See All Tasks
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          {nextTasks.length === 0 ? (
            <div className="px-7 py-12 text-center space-y-5">
              <p className="text-xl font-semibold text-ink">You have finished every open task.</p>
              <p className="text-lg text-ink-muted max-w-md mx-auto">
                Take a breather, or add something new when you are ready for your next study block.
              </p>
              <button
                type="button"
                onClick={onOpenNewTask}
                className="inline-flex items-center gap-2 min-h-[54px] px-6 rounded-xl bg-brand hover:bg-brand-hover text-white text-lg font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/30"
              >
                <Plus className="w-5 h-5" />
                Add a Task
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {nextTasks.map((task) => {
                const overdue = isOverdue(task, today);
                return (
                  <li key={task.id} className="flex items-start gap-4 px-7 py-5 hover:bg-canvas/70 transition-colors">
                    <button
                      type="button"
                      onClick={() => onToggleTask(task.id)}
                      aria-label={`Mark "${task.title}" as done`}
                      className="mt-0.5 flex items-center justify-center w-11 h-11 rounded-xl border-2 border-line-strong bg-white text-transparent hover:border-brand hover:bg-brand-soft/60 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/30"
                    >
                      <Check className="w-6 h-6" />
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className="text-lg font-semibold text-ink leading-snug">{task.title}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-base text-ink-muted">
                        <span>{task.subject}</span>
                        <span aria-hidden="true">·</span>
                        <span className={`inline-flex items-center gap-1 ${overdue ? "text-danger font-medium" : ""}`}>
                          {overdue && <AlertCircle className="w-4 h-4 shrink-0" />}
                          {overdue ? `Overdue (${formatDueLabel(task.dueDate, today)})` : formatDueLabel(task.dueDate, today)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{task.estimatedMinutes} min</span>
                        {task.priority === "high" && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-warn font-medium">{formatPriorityLabel(task.priority)}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="lg:col-span-5 rounded-2xl bg-surface border border-line p-7 space-y-6">
          <div>
            <h2 className="text-2xl font-semibold text-ink">Focus Timer</h2>
            <p className="mt-1 text-base text-ink-muted">
              Choose a gentle study block and stay with one task.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2" role="group" aria-label="Timer length presets">
            {TIMER_PRESETS.map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={() => onSelectTimerDuration(mins)}
                className={`min-h-[48px] rounded-xl text-base font-semibold tabular-nums transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/25 ${
                  timerDurationMinutes === mins
                    ? "bg-brand-soft text-brand border border-brand/30"
                    : "bg-surface-soft text-ink hover:bg-surface-hover border border-transparent"
                }`}
              >
                {mins} min
              </button>
            ))}
          </div>

          <div className="rounded-2xl bg-canvas py-9 px-6 text-center">
            <p
              className="text-6xl sm:text-7xl font-bold text-ink tracking-tight tabular-nums leading-none"
              aria-live="polite"
            >
              {formatClock(timerSecondsLeft)}
            </p>
            <p className="mt-3 text-base font-medium text-ink-muted">
              {timerRunning
                ? "Session in progress — keep going calmly"
                : timerSecondsLeft === 0
                  ? "Session finished — nice work"
                  : elapsedSeconds > 0
                    ? "Paused — ready when you are"
                    : "Ready to start"}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={onToggleTimer}
              className="flex-1 inline-flex items-center justify-center gap-2.5 min-h-[56px] px-6 rounded-xl bg-brand hover:bg-brand-hover text-white text-lg font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/30"
            >
              {timerRunning ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
              {timerRunning ? "Pause" : elapsedSeconds > 0 && timerSecondsLeft > 0 ? "Resume" : "Start Focus"}
            </button>
            <button
              type="button"
              onClick={onResetTimer}
              aria-label="Reset focus timer"
              className="inline-flex items-center justify-center gap-2 min-h-[56px] px-5 rounded-xl bg-surface-soft hover:bg-surface-hover text-ink text-lg font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/25"
            >
              <RotateCcw className="w-5 h-5" />
              Reset
            </button>
          </div>

          {canLogEarly && (
            <button
              type="button"
              onClick={onLogElapsedMinutes}
              className="w-full min-h-[48px] px-4 rounded-xl border border-line-strong text-base font-semibold text-brand hover:bg-surface-soft transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/25"
            >
              Save {Math.max(1, Math.floor(elapsedSeconds / 60))} Focused Min to Today
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
