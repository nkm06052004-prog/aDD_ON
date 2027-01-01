import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckSquare, Home, MessageCircleQuestion, Plus } from "lucide-react";
import { HelperView } from "./components/HelperView";
import { HomeView } from "./components/HomeView";
import { TaskModal } from "./components/TaskModal";
import { TasksView } from "./components/TasksView";
import type {
  ActiveScreen,
  HelperMessage,
  StudyTask,
  SuggestedTask,
  TaskPriority,
} from "./types";
import {
  getTodayString,
  loadHelperMessages,
  loadMinutesToday,
  saveHelperMessages,
  saveMinutesToday,
} from "./utils/dateAndStorage";

const NAV_ITEMS: { id: ActiveScreen; label: string; icon: typeof Home }[] = [
  { id: "home", label: "Home", icon: Home },
  { id: "tasks", label: "My Tasks", icon: CheckSquare },
  { id: "helper", label: "Ask the Helper", icon: MessageCircleQuestion },
];

export default function App() {
  const [activeScreen, setActiveScreen] = useState<ActiveScreen>("home");
  const [tasks, setTasks] = useState<StudyTask[]>([]);
  const [isLoadingTasks, setIsLoadingTasks] = useState(true);
  const [tasksError, setTasksError] = useState<string | null>(null);

  const [helperMessages, setHelperMessages] = useState<HelperMessage[]>(() => loadHelperMessages());
  const [minutesToday, setMinutesToday] = useState<number>(() => loadMinutesToday());

  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<StudyTask | null>(null);
  const [notice, setNotice] = useState<{ text: string; isError?: boolean } | null>(null);

  // Focus timer state lives here so switching screens never interrupts a study session
  const [timerDurationMinutes, setTimerDurationMinutes] = useState(25);
  const [timerSecondsLeft, setTimerSecondsLeft] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);

  const showNotice = useCallback((text: string, isError = false) => {
    setNotice({ text, isError });
  }, []);

  const fetchTasks = useCallback(async (showLoading = false): Promise<boolean> => {
    if (showLoading) {
      setIsLoadingTasks(true);
    }
    try {
      const response = await fetch("/api/tasks", { cache: "no-store" });
      const data = (await response.json().catch(() => ({}))) as {
        tasks?: StudyTask[];
        error?: string;
      };
      if (!response.ok || !Array.isArray(data.tasks)) {
        const message =
          typeof data.error === "string" && data.error.trim()
            ? data.error
            : "Could not load tasks from Supabase.";
        setTasksError(message);
        return false;
      }
      setTasks(data.tasks);
      setTasksError(null);
      return true;
    } catch (err: unknown) {
      setTasksError(
        err instanceof Error ? err.message : "Could not reach the server to load tasks."
      );
      return false;
    } finally {
      setIsLoadingTasks(false);
    }
  }, []);

  useEffect(() => {
    void fetchTasks(true);
  }, [fetchTasks]);

  useEffect(() => {
    saveHelperMessages(helperMessages);
  }, [helperMessages]);

  useEffect(() => {
    saveMinutesToday(minutesToday);
  }, [minutesToday]);

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(null), notice.isError ? 5200 : 3200);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  useEffect(() => {
    if (!timerRunning) return;
    const interval = window.setInterval(() => {
      setTimerSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          setMinutesToday((m) => m + timerDurationMinutes);
          showNotice(`Focus session complete — added ${timerDurationMinutes} minutes to today.`);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [timerRunning, timerDurationMinutes, showNotice]);

  const handleSelectTimerDuration = (minutes: number) => {
    setTimerRunning(false);
    setTimerDurationMinutes(minutes);
    setTimerSecondsLeft(minutes * 60);
  };

  const handleToggleTimer = () => {
    if (timerSecondsLeft === 0) {
      setTimerSecondsLeft(timerDurationMinutes * 60);
      setTimerRunning(true);
      return;
    }
    setTimerRunning((prev) => !prev);
  };

  const handleResetTimer = () => {
    setTimerRunning(false);
    setTimerSecondsLeft(timerDurationMinutes * 60);
  };

  const handleLogElapsedMinutes = () => {
    const elapsedMinutes = Math.max(
      1,
      Math.floor((timerDurationMinutes * 60 - timerSecondsLeft) / 60)
    );
    setMinutesToday((m) => m + elapsedMinutes);
    setTimerRunning(false);
    setTimerSecondsLeft(timerDurationMinutes * 60);
    showNotice(`Saved ${elapsedMinutes} focused ${elapsedMinutes === 1 ? "minute" : "minutes"} to today.`);
  };

  const handleOpenNewTask = () => {
    setEditingTask(null);
    setIsTaskModalOpen(true);
  };

  const handleEditTask = (task: StudyTask) => {
    setEditingTask(task);
    setIsTaskModalOpen(true);
  };

  const handleSaveTask = async (data: {
    id?: string;
    title: string;
    subject: string;
    dueDate: string;
    priority: TaskPriority;
    estimatedMinutes: number;
    notes: string;
  }): Promise<{ ok: true } | { ok: false; error: string }> => {
    if (data.id) {
      try {
        const response = await fetch(`/api/tasks/${encodeURIComponent(data.id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: data.title,
            subject: data.subject,
            dueDate: data.dueDate,
            priority: data.priority,
            estimatedMinutes: data.estimatedMinutes,
            notes: data.notes,
          }),
        });
        const json = (await response.json().catch(() => ({}))) as {
          task?: StudyTask;
          error?: string;
        };
        if (!response.ok || !json.task?.id) {
          const message = json.error || "Could not save changes to Supabase.";
          return { ok: false, error: message };
        }
        await fetchTasks(false);
        showNotice("Task updated in Supabase.");
        return { ok: true };
      } catch (err: unknown) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : "Could not reach Supabase to update task.",
        };
      }
    }

    // INSERT into Supabase public.tasks — Supabase generates `id` and allows NULL `user_id`.
    try {
      const response = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: data.title,
          subject: data.subject,
          notes: data.notes,
          dueDate: data.dueDate,
          estimatedMinutes: data.estimatedMinutes,
          priority: data.priority,
          status: "pending",
        }),
      });
      const json = (await response.json().catch(() => ({}))) as {
        task?: StudyTask;
        error?: string;
      };
      if (!response.ok || !json.task?.id) {
        const message =
          json.error || "Could not insert task into Supabase. Please check your table permissions.";
        return { ok: false, error: message };
      }
      await fetchTasks(false);
      showNotice("Task added to Supabase.");
      return { ok: true };
    } catch (err: unknown) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Could not reach Supabase to add task.",
      };
    }
  };

  const handleToggleTask = (id: string) => {
    const existing = tasks.find((t) => t.id === id);
    if (!existing) return;
    const nextCompleted = !existing.completed;

    void (async () => {
      try {
        const response = await fetch(`/api/tasks/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ completed: nextCompleted }),
        });
        const json = (await response.json().catch(() => ({}))) as {
          task?: StudyTask;
          error?: string;
        };
        if (!response.ok || !json.task?.id) {
          const message = json.error || "Could not update task status in Supabase.";
          setTasksError(message);
          showNotice(message, true);
          return;
        }
        await fetchTasks(false);
        showNotice(nextCompleted ? "Nice work — task marked as done." : "Task reopened.");
      } catch (err: unknown) {
        const message =
          err instanceof Error ? err.message : "Could not update task status in Supabase.";
        setTasksError(message);
        showNotice(message, true);
      }
    })();
  };

  const handleDeleteTask = (id: string) => {
    void (async () => {
      try {
        const response = await fetch(`/api/tasks/${encodeURIComponent(id)}`, {
          method: "DELETE",
        });
        const json = (await response.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
        };
        if (!response.ok || !json.ok) {
          const message = json.error || "Could not delete task from Supabase.";
          setTasksError(message);
          showNotice(message, true);
          return;
        }
        await fetchTasks(false);
        showNotice("Task deleted from Supabase.");
      } catch (err: unknown) {
        const message =
          err instanceof Error ? err.message : "Could not delete task from Supabase.";
        setTasksError(message);
        showNotice(message, true);
      }
    })();
  };

  const handleAddSuggestedTask = async (suggestion: SuggestedTask): Promise<boolean> => {
    try {
      const response = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: suggestion.title,
          subject: suggestion.subject || "General",
          notes: "Added from Ask the Helper.",
          dueDate: getTodayString(),
          estimatedMinutes: suggestion.estimatedMinutes || 25,
          priority: "medium",
          status: "pending",
        }),
      });
      const json = (await response.json().catch(() => ({}))) as {
        task?: StudyTask;
        error?: string;
      };
      if (!response.ok || !json.task?.id) {
        showNotice(json.error || "Could not add suggested task to Supabase.", true);
        return false;
      }
      await fetchTasks(false);
      showNotice(`Added "${suggestion.title}" to Supabase.`);
      return true;
    } catch (err: unknown) {
      showNotice(
        err instanceof Error ? err.message : "Could not reach Supabase to add task.",
        true
      );
      return false;
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="md:sticky md:top-0 z-30 bg-surface/95 backdrop-blur-sm border-b border-line">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-[72px] md:h-20 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveScreen("home")}
            className="font-display text-2xl font-bold tracking-tight text-ink whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/25 rounded-lg"
          >
            ClearDay
          </button>

          <nav
            className="hidden md:flex items-center gap-8"
            aria-label="Main navigation"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeScreen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveScreen(item.id)}
                  aria-current={isActive ? "page" : undefined}
                  className={`relative py-2 text-lg font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/25 rounded-md ${
                    isActive ? "text-brand" : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 right-0 -bottom-[18px] h-[3px] rounded-t-full bg-brand"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handleOpenNewTask}
              className="inline-flex items-center gap-2 min-h-[48px] px-5 rounded-xl bg-brand hover:bg-brand-hover text-white text-base font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/30"
            >
              <Plus className="w-5 h-5" />
              Add Task
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-5 sm:px-8 pt-8 pb-28 md:pb-14 space-y-6">
        {tasksError && (
          <div
            role="alert"
            className="rounded-2xl bg-danger-soft border border-danger/25 px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-danger shrink-0 mt-0.5" />
              <p className="text-base font-medium text-danger leading-snug">{tasksError}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void fetchTasks(true)}
                className="min-h-[44px] px-4 rounded-xl bg-white text-danger text-base font-semibold border border-danger/30 hover:bg-danger-soft transition-colors whitespace-nowrap"
              >
                Try Again
              </button>
              <button
                type="button"
                onClick={() => setTasksError(null)}
                className="min-h-[44px] px-4 rounded-xl text-danger text-base font-semibold hover:bg-white/60 transition-colors whitespace-nowrap"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {isLoadingTasks && tasks.length === 0 ? (
          <div className="rounded-2xl bg-surface border border-line p-10 text-center">
            <p className="text-lg font-medium text-ink-muted">Loading your tasks from Supabase...</p>
          </div>
        ) : (
          <>
            {activeScreen === "home" && (
              <HomeView
                tasks={tasks}
                minutesToday={minutesToday}
                timerDurationMinutes={timerDurationMinutes}
                timerSecondsLeft={timerSecondsLeft}
                timerRunning={timerRunning}
                onSelectTimerDuration={handleSelectTimerDuration}
                onToggleTimer={handleToggleTimer}
                onResetTimer={handleResetTimer}
                onLogElapsedMinutes={handleLogElapsedMinutes}
                onToggleTask={handleToggleTask}
                onOpenNewTask={handleOpenNewTask}
                onNavigate={setActiveScreen}
              />
            )}
            {activeScreen === "tasks" && (
              <TasksView
                tasks={tasks}
                onToggleTask={handleToggleTask}
                onOpenNewTask={handleOpenNewTask}
                onEditTask={handleEditTask}
                onDeleteTask={handleDeleteTask}
              />
            )}
            {activeScreen === "helper" && (
              <HelperView
                tasks={tasks}
                messages={helperMessages}
                onUpdateMessages={setHelperMessages}
                onAddSuggestedTask={handleAddSuggestedTask}
              />
            )}
          </>
        )}
      </main>

      <footer className="hidden md:block border-t border-line bg-surface">
        <div className="max-w-6xl mx-auto px-8 py-5 flex items-center justify-between text-base text-ink-muted">
          <span>ClearDay Study Planner</span>
          <span>Tasks synced with Supabase</span>
        </div>
      </footer>

      {/* Mobile Bottom Navigation (64px height, compact single-line tabs) */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-16 bg-surface border-t border-line grid grid-cols-3"
        aria-label="Mobile navigation"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeScreen === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveScreen(item.id)}
              aria-current={isActive ? "page" : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-brand/25 ${
                isActive ? "text-brand bg-brand-soft/40" : "text-ink-muted hover:text-ink"
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Non-intrusive Feedback Notice */}
      {notice && (
        <div
          role={notice.isError ? "alert" : "status"}
          aria-live="polite"
          className={`fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-40 rounded-xl px-6 py-3.5 text-base font-medium shadow-lg max-w-[92vw] ${
            notice.isError ? "bg-danger text-white" : "bg-ink text-white"
          }`}
        >
          {notice.text}
        </div>
      )}

      <TaskModal
        isOpen={isTaskModalOpen}
        editingTask={editingTask}
        onClose={() => {
          setIsTaskModalOpen(false);
          setEditingTask(null);
        }}
        onSave={handleSaveTask}
      />
    </div>
  );
}
