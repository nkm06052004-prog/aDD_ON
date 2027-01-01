export type ActiveScreen = "home" | "tasks" | "helper";

export type TaskPriority = "low" | "medium" | "high";

export type TaskFilter = "all" | "today" | "upcoming" | "completed";

export interface StudyTask {
  id: string;
  title: string;
  subject: string;
  dueDate: string; // YYYY-MM-DD
  priority: TaskPriority;
  estimatedMinutes: number;
  notes: string;
  completed: boolean;
  completedAt: string | null;
  createdAt: string;
}

export interface SuggestedTask {
  title: string;
  subject: string;
  estimatedMinutes: number;
}

export interface HelperMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  suggestedTasks?: SuggestedTask[];
  createdAt: string;
}

export interface StudyMinutesLog {
  date: string; // YYYY-MM-DD
  minutes: number;
}

export const SUBJECT_OPTIONS = [
  "Computer Science",
  "Math",
  "English",
  "Biology",
  "History",
  "Science",
  "Language",
  "Study Skills",
  "General",
] as const;
