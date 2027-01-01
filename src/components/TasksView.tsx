import { useMemo, useState } from "react";
import { AlertCircle, Check, Pencil, Plus, Search, Trash2 } from "lucide-react";
import type { StudyTask, TaskFilter } from "../types";
import {
  formatDueLabel,
  formatPriorityLabel,
  getTodayString,
  isDueToday,
  isOverdue,
  isUpcoming,
} from "../utils/dateAndStorage";

interface TasksViewProps {
  tasks: StudyTask[];
  onToggleTask: (id: string) => void;
  onOpenNewTask: () => void;
  onEditTask: (task: StudyTask) => void;
  onDeleteTask: (id: string) => void;
}

const FILTERS: { id: TaskFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "today", label: "Due Today" },
  { id: "upcoming", label: "Upcoming" },
  { id: "completed", label: "Completed" },
];

export function TasksView({
  tasks,
  onToggleTask,
  onOpenNewTask,
  onEditTask,
  onDeleteTask,
}: TasksViewProps) {
  const [activeFilter, setActiveFilter] = useState<TaskFilter>("all");
  const [selectedSubject, setSelectedSubject] = useState<string>("All subjects");
  const [searchQuery, setSearchQuery] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const today = getTodayString();

  const subjects = useMemo(() => {
    const unique = Array.from(new Set(tasks.map((t) => t.subject).filter(Boolean))).sort();
    return ["All subjects", ...unique];
  }, [tasks]);

  const counts = useMemo(() => {
    return {
      all: tasks.length,
      today: tasks.filter((t) => !t.completed && (isDueToday(t, today) || isOverdue(t, today))).length,
      upcoming: tasks.filter((t) => isUpcoming(t, today)).length,
      completed: tasks.filter((t) => t.completed).length,
    };
  }, [tasks, today]);

  const filteredTasks = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return tasks
      .filter((task) => {
        if (activeFilter === "today") {
          return !task.completed && (isDueToday(task, today) || isOverdue(task, today));
        }
        if (activeFilter === "upcoming") {
          return isUpcoming(task, today);
        }
        if (activeFilter === "completed") {
          return task.completed;
        }
        return true;
      })
      .filter((task) => selectedSubject === "All subjects" || task.subject === selectedSubject)
      .filter((task) => {
        if (!query) return true;
        return (
          task.title.toLowerCase().includes(query) ||
          task.subject.toLowerCase().includes(query) ||
          task.notes.toLowerCase().includes(query)
        );
      })
      .sort((a, b) => {
        if (a.completed !== b.completed) {
          return a.completed ? 1 : -1;
        }
        const aDate = a.dueDate || "9999-99-99";
        const bDate = b.dueDate || "9999-99-99";
        if (aDate !== bDate) return aDate.localeCompare(bDate);
        const rank = { high: 0, medium: 1, low: 2 };
        return rank[a.priority] - rank[b.priority];
      });
  }, [tasks, activeFilter, selectedSubject, searchQuery, today]);

  return (
    <div className="space-y-7">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl sm:text-4xl font-bold text-ink tracking-tight">My Tasks</h1>
          <p className="mt-2 text-lg text-ink-muted">
            Check off each task when it is done. Everything saves automatically on this device.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenNewTask}
          className="inline-flex items-center justify-center gap-2.5 min-h-[56px] px-7 rounded-xl bg-brand hover:bg-brand-hover text-white text-lg font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/30"
        >
          <Plus className="w-5 h-5" />
          Add a Task
        </button>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="rounded-2xl bg-surface border border-line p-5 space-y-4">
        <div
          className="flex flex-wrap gap-2"
          role="tablist"
          aria-label="Filter tasks"
        >
          {FILTERS.map((filter) => {
            const active = activeFilter === filter.id;
            return (
              <button
                key={filter.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveFilter(filter.id)}
                className={`min-h-[48px] px-5 rounded-xl text-base font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/25 ${
                  active
                    ? "bg-brand text-white"
                    : "bg-surface-soft text-ink hover:bg-surface-hover"
                }`}
              >
                {filter.label}
                <span className={`ml-2 tabular-nums ${active ? "text-white/90" : "text-ink-muted"}`}>
                  {counts[filter.id]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="relative sm:col-span-8">
            <Search
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-ink-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tasks by name, subject, or note"
              aria-label="Search tasks"
              className="w-full min-h-[52px] pl-12 pr-4 rounded-xl border border-line-strong bg-white text-base text-ink placeholder:text-ink-muted/75 focus-visible:outline-none focus-visible:border-brand focus-visible:ring-4 focus-visible:ring-brand/20"
            />
          </div>
          <div className="sm:col-span-4">
            <select
              value={selectedSubject}
              onChange={(e) => setSelectedSubject(e.target.value)}
              aria-label="Filter by subject"
              className="w-full min-h-[52px] px-4 rounded-xl border border-line-strong bg-white text-base text-ink focus-visible:outline-none focus-visible:border-brand focus-visible:ring-4 focus-visible:ring-brand/20"
            >
              {subjects.map((subject) => (
                <option key={subject} value={subject}>
                  {subject}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Task List */}
      <div className="rounded-2xl bg-surface border border-line overflow-hidden">
        {filteredTasks.length === 0 ? (
          <div className="px-7 py-14 text-center space-y-5">
            <h2 className="text-2xl font-semibold text-ink">
              {searchQuery || selectedSubject !== "All subjects"
                ? "No matching tasks found"
                : activeFilter === "completed"
                  ? "No completed tasks yet"
                  : activeFilter === "today"
                    ? "Nothing due today"
                    : "Your task list is empty"}
            </h2>
            <p className="text-lg text-ink-muted max-w-md mx-auto">
              {searchQuery || selectedSubject !== "All subjects"
                ? "Try clearing your search or choosing another subject."
                : "Add a study task with a clear subject and time estimate to stay on track."}
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              {(searchQuery || selectedSubject !== "All subjects" || activeFilter !== "all") && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setSelectedSubject("All subjects");
                    setActiveFilter("all");
                  }}
                  className="min-h-[54px] px-6 rounded-xl bg-surface-soft hover:bg-surface-hover text-ink text-lg font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/25"
                >
                  Clear Filters
                </button>
              )}
              <button
                type="button"
                onClick={onOpenNewTask}
                className="inline-flex items-center gap-2 min-h-[54px] px-6 rounded-xl bg-brand hover:bg-brand-hover text-white text-lg font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/30"
              >
                <Plus className="w-5 h-5" />
                Add First Task
              </button>
            </div>
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {filteredTasks.map((task) => {
              const overdue = isOverdue(task, today);
              const isConfirming = confirmDeleteId === task.id;
              return (
                <li
                  key={task.id}
                  className={`flex flex-col sm:flex-row sm:items-start gap-4 px-6 sm:px-7 py-6 transition-colors ${
                    task.completed ? "bg-canvas/60" : "hover:bg-canvas/50"
                  }`}
                >
                  <div className="flex items-start gap-4 flex-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => onToggleTask(task.id)}
                      aria-label={
                        task.completed
                          ? `Mark "${task.title}" as not done`
                          : `Mark "${task.title}" as done`
                      }
                      aria-pressed={task.completed}
                      className={`mt-0.5 flex items-center justify-center w-12 h-12 rounded-xl border-2 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/30 ${
                        task.completed
                          ? "bg-done border-done text-white"
                          : "bg-white border-line-strong text-transparent hover:border-brand hover:bg-brand-soft/60"
                      }`}
                    >
                      <Check className="w-6 h-6" />
                    </button>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p
                        className={`text-xl font-semibold leading-snug ${
                          task.completed ? "text-ink-muted line-through" : "text-ink"
                        }`}
                      >
                        {task.title}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-base text-ink-muted">
                        <span>{task.subject}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`inline-flex items-center gap-1.5 ${
                            task.completed
                              ? "text-done font-medium"
                              : overdue
                                ? "text-danger font-medium"
                                : ""
                          }`}
                        >
                          {overdue && !task.completed && <AlertCircle className="w-4 h-4 shrink-0" />}
                          {task.completed
                            ? "Done"
                            : overdue
                              ? `Overdue (${formatDueLabel(task.dueDate, today)})`
                              : formatDueLabel(task.dueDate, today)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{task.estimatedMinutes} min</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            !task.completed && task.priority === "high"
                              ? "text-warn font-medium"
                              : ""
                          }
                        >
                          {formatPriorityLabel(task.priority)}
                        </span>
                      </div>

                      {task.notes && (
                        <p className="pt-1 text-base text-ink-muted leading-relaxed max-w-[68ch]">
                          {task.notes}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pl-16 sm:pl-0 shrink-0">
                    {isConfirming ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteTask(task.id);
                            setConfirmDeleteId(null);
                          }}
                          className="min-h-[46px] px-4 rounded-xl bg-danger text-white text-base font-semibold hover:bg-[#931c23] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-danger/30"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[46px] px-4 rounded-xl bg-surface-soft text-ink text-base font-semibold hover:bg-surface-hover transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/25"
                        >
                          Keep
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => onEditTask(task)}
                          className="inline-flex items-center gap-2 min-h-[46px] px-4 rounded-xl bg-surface-soft hover:bg-surface-hover text-ink text-base font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/25"
                        >
                          <Pencil className="w-4 h-4" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(task.id)}
                          aria-label={`Delete "${task.title}"`}
                          className="inline-flex items-center justify-center w-[46px] h-[46px] rounded-xl bg-surface-soft hover:bg-danger-soft text-ink-muted hover:text-danger transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-danger/25"
                        >
                          <Trash2 className="w-5 h-5" />
                        </button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
