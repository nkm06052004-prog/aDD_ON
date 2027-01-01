import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { SUBJECT_OPTIONS, type StudyTask, type TaskPriority } from "../types";
import { getOffsetDateString, getTodayString } from "../utils/dateAndStorage";

interface TaskModalProps {
  isOpen: boolean;
  editingTask: StudyTask | null;
  onClose: () => void;
  onSave: (data: {
    id?: string;
    title: string;
    subject: string;
    dueDate: string;
    priority: TaskPriority;
    estimatedMinutes: number;
    notes: string;
  }) => Promise<{ ok: true } | { ok: false; error: string }>;
}

const DURATION_PRESETS = [15, 25, 45, 60];

export function TaskModal({ isOpen, editingTask, onClose, onSave }: TaskModalProps) {
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState<string>("General");
  const [dueDate, setDueDate] = useState(getTodayString());
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [estimatedMinutes, setEstimatedMinutes] = useState(25);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editingTask) {
      setTitle(editingTask.title);
      setSubject(editingTask.subject);
      setDueDate(editingTask.dueDate);
      setPriority(editingTask.priority);
      setEstimatedMinutes(editingTask.estimatedMinutes);
      setNotes(editingTask.notes);
    } else {
      setTitle("");
      setSubject("General");
      setDueDate(getTodayString());
      setPriority("medium");
      setEstimatedMinutes(25);
      setNotes("");
    }
    setError("");
    setIsSaving(false);
  }, [isOpen, editingTask]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const today = getTodayString();
  const tomorrow = getOffsetDateString(1);
  const nextWeek = getOffsetDateString(7);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    const cleanedTitle = title.trim();
    if (!cleanedTitle) {
      setError("Please write a short name for your task.");
      return;
    }
    setError("");
    setIsSaving(true);
    try {
      const result = await onSave({
        id: editingTask?.id,
        title: cleanedTitle,
        subject: subject.trim() || "General",
        dueDate,
        priority,
        estimatedMinutes: Math.min(Math.max(Math.round(estimatedMinutes) || 25, 5), 240),
        notes: notes.trim(),
      });
      if (result.ok) {
        onClose();
      } else {
        setError(result.error);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not save task to Supabase.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0e2235]/40 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-surface border border-line shadow-xl">
        <div className="flex items-center justify-between gap-4 px-6 py-5 border-b border-line">
          <h2 id="task-modal-title" className="text-2xl font-semibold text-ink">
            {editingTask ? "Edit Task" : "Add a New Task"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="flex items-center justify-center w-11 h-11 rounded-xl text-ink-muted hover:text-ink hover:bg-surface-soft transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/25 shrink-0"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          <div>
            <label htmlFor="task-title-input" className="block text-base font-semibold text-ink mb-2">
              What do you need to do?
            </label>
            <input
              id="task-title-input"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (error) setError("");
              }}
              placeholder="For example: Read chapter 3 notes"
              autoFocus
              maxLength={140}
              className="w-full min-h-[54px] px-4 rounded-xl border border-line-strong bg-white text-lg text-ink placeholder:text-ink-muted/70 focus-visible:outline-none focus-visible:border-brand focus-visible:ring-4 focus-visible:ring-brand/20"
            />
            {error && (
              <p className="mt-2 text-base font-medium text-danger" role="alert">
                {error}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label htmlFor="task-subject-select" className="block text-base font-semibold text-ink mb-2">
                Subject
              </label>
              <select
                id="task-subject-select"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full min-h-[52px] px-4 rounded-xl border border-line-strong bg-white text-base text-ink focus-visible:outline-none focus-visible:border-brand focus-visible:ring-4 focus-visible:ring-brand/20"
              >
                {!(SUBJECT_OPTIONS as readonly string[]).includes(subject) && subject && (
                  <option value={subject}>{subject}</option>
                )}
                {SUBJECT_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="task-due-input" className="block text-base font-semibold text-ink mb-2">
                Due date
              </label>
              <input
                id="task-due-input"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full min-h-[52px] px-4 rounded-xl border border-line-strong bg-white text-base text-ink tabular-nums focus-visible:outline-none focus-visible:border-brand focus-visible:ring-4 focus-visible:ring-brand/20"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              { label: "Today", value: today },
              { label: "Tomorrow", value: tomorrow },
              { label: "Next Week", value: nextWeek },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => setDueDate(item.value)}
                className={`min-h-[44px] px-4 rounded-xl text-base font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/25 ${
                  dueDate === item.value
                    ? "bg-brand-soft text-brand border border-brand/30"
                    : "bg-surface-soft text-ink-muted hover:text-ink hover:bg-surface-hover border border-transparent"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div>
            <span className="block text-base font-semibold text-ink mb-2">How important is it?</span>
            <div className="grid grid-cols-3 gap-2.5">
              {(
                [
                  { value: "low", label: "Low" },
                  { value: "medium", label: "Medium" },
                  { value: "high", label: "High" },
                ] as const
              ).map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setPriority(option.value)}
                  className={`min-h-[50px] px-4 rounded-xl text-base font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/25 ${
                    priority === option.value
                      ? "bg-brand text-white"
                      : "bg-surface-soft text-ink hover:bg-surface-hover"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="task-minutes-input" className="block text-base font-semibold text-ink mb-2">
              Estimated study time (minutes)
            </label>
            <div className="flex flex-wrap items-center gap-2.5">
              {DURATION_PRESETS.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => setEstimatedMinutes(mins)}
                  className={`min-h-[48px] px-4 rounded-xl text-base font-medium tabular-nums transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/25 ${
                    estimatedMinutes === mins
                      ? "bg-brand-soft text-brand border border-brand/30"
                      : "bg-surface-soft text-ink hover:bg-surface-hover border border-transparent"
                  }`}
                >
                  {mins} min
                </button>
              ))}
              <input
                id="task-minutes-input"
                type="number"
                min={5}
                max={240}
                value={estimatedMinutes}
                onChange={(e) => setEstimatedMinutes(Number(e.target.value))}
                className="w-24 min-h-[48px] px-3 rounded-xl border border-line-strong bg-white text-base text-ink tabular-nums focus-visible:outline-none focus-visible:border-brand focus-visible:ring-4 focus-visible:ring-brand/20"
              />
            </div>
          </div>

          <div>
            <label htmlFor="task-notes-input" className="block text-base font-semibold text-ink mb-2">
              Notes (optional)
            </label>
            <textarea
              id="task-notes-input"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={400}
              placeholder="Add page numbers, links, or a helpful reminder"
              className="w-full p-4 rounded-xl border border-line-strong bg-white text-base text-ink placeholder:text-ink-muted/70 resize-none focus-visible:outline-none focus-visible:border-brand focus-visible:ring-4 focus-visible:ring-brand/20"
            />
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-2 border-t border-line">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="min-h-[54px] px-6 rounded-xl text-lg font-semibold text-ink bg-surface-soft hover:bg-surface-hover transition-colors whitespace-nowrap disabled:opacity-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/25"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="min-h-[54px] px-7 rounded-xl text-lg font-semibold text-white bg-brand hover:bg-brand-hover transition-colors whitespace-nowrap disabled:opacity-60 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/30"
            >
              {isSaving ? "Saving..." : editingTask ? "Save Changes" : "Save Task"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
