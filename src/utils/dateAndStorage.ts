import type { HelperMessage, StudyMinutesLog, StudyTask } from "../types";

const TASKS_STORAGE_KEY = "clearday_study_tasks_v1";
const HELPER_STORAGE_KEY = "clearday_helper_messages_v1";
const MINUTES_STORAGE_KEY = "clearday_study_minutes_v1";

export function toDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getTodayString(): string {
  return toDateString(new Date());
}

export function getOffsetDateString(daysFromToday: number): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + daysFromToday);
  return toDateString(d);
}

export function isOverdue(task: StudyTask, today: string): boolean {
  return !task.completed && Boolean(task.dueDate) && task.dueDate < today;
}

export function isDueToday(task: StudyTask, today: string): boolean {
  return Boolean(task.dueDate) && task.dueDate === today;
}

export function isUpcoming(task: StudyTask, today: string): boolean {
  return !task.completed && (!task.dueDate || task.dueDate > today);
}

export function isCompletedThisWeek(task: StudyTask): boolean {
  if (!task.completed || !task.completedAt) {
    return false;
  }
  const completedDate = new Date(task.completedAt);
  const now = new Date();
  const diffMs = now.getTime() - completedDate.getTime();
  return diffMs >= 0 && diffMs <= 7 * 24 * 60 * 60 * 1000;
}

export function formatDueLabel(dueDate: string, today: string): string {
  if (!dueDate) {
    return "No due date";
  }
  if (dueDate === today) {
    return "Due today";
  }
  const tomorrow = getOffsetDateString(1);
  if (dueDate === tomorrow) {
    return "Due tomorrow";
  }
  const yesterday = getOffsetDateString(-1);
  if (dueDate === yesterday) {
    return "Due yesterday";
  }
  const parts = dueDate.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return dueDate;
  }
  const dateObj = new Date(parts[0], parts[1] - 1, parts[2]);
  return dateObj.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export function formatPriorityLabel(priority: StudyTask["priority"]): string {
  if (priority === "high") return "High priority";
  if (priority === "low") return "Low priority";
  return "Medium priority";
}

function getStarterTasks(): StudyTask[] {
  const today = getTodayString();
  const tomorrow = getOffsetDateString(1);
  const inThreeDays = getOffsetDateString(3);
  const nowIso = new Date().toISOString();

  return [
    {
      id: "starter-1",
      title: "Review chapter 4 flashcards on cell division",
      subject: "Biology",
      dueDate: today,
      priority: "high",
      estimatedMinutes: 25,
      notes: "Focus on the stages of mitosis and practice naming each one from memory.",
      completed: false,
      completedAt: null,
      createdAt: nowIso,
    },
    {
      id: "starter-2",
      title: "Finish practice problems 1 through 10",
      subject: "Math",
      dueDate: today,
      priority: "medium",
      estimatedMinutes: 40,
      notes: "Show each step neatly so it is easy to review before Friday's quiz.",
      completed: false,
      completedAt: null,
      createdAt: nowIso,
    },
    {
      id: "starter-3",
      title: "Write outline for short book reflection",
      subject: "English",
      dueDate: tomorrow,
      priority: "medium",
      estimatedMinutes: 30,
      notes: "Include one main idea and two short quotes from the reading.",
      completed: false,
      completedAt: null,
      createdAt: nowIso,
    },
    {
      id: "starter-4",
      title: "Read pages 84 to 98 and jot down three questions",
      subject: "History",
      dueDate: inThreeDays,
      priority: "low",
      estimatedMinutes: 35,
      notes: "",
      completed: false,
      completedAt: null,
      createdAt: nowIso,
    },
  ];
}

export function loadTasks(): StudyTask[] {
  try {
    const raw = window.localStorage.getItem(TASKS_STORAGE_KEY);
    if (!raw) {
      return getStarterTasks();
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return getStarterTasks();
    }
    return parsed;
  } catch {
    return getStarterTasks();
  }
}

export function saveTasks(tasks: StudyTask[]): void {
  try {
    window.localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(tasks));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadHelperMessages(): HelperMessage[] {
  try {
    const raw = window.localStorage.getItem(HELPER_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveHelperMessages(messages: HelperMessage[]): void {
  try {
    window.localStorage.setItem(HELPER_STORAGE_KEY, JSON.stringify(messages.slice(-40)));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadMinutesToday(): number {
  const today = getTodayString();
  try {
    const raw = window.localStorage.getItem(MINUTES_STORAGE_KEY);
    if (!raw) {
      return 0;
    }
    const parsed = JSON.parse(raw) as StudyMinutesLog;
    if (parsed && parsed.date === today && typeof parsed.minutes === "number") {
      return Math.max(0, Math.round(parsed.minutes));
    }
    return 0;
  } catch {
    return 0;
  }
}

export function saveMinutesToday(minutes: number): void {
  const entry: StudyMinutesLog = {
    date: getTodayString(),
    minutes: Math.max(0, Math.round(minutes)),
  };
  try {
    window.localStorage.setItem(MINUTES_STORAGE_KEY, JSON.stringify(entry));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function createId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
