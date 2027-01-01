import { useEffect, useRef, useState } from "react";
import { BookOpen, Check, Plus, RotateCcw, Send } from "lucide-react";
import type { HelperMessage, StudyTask, SuggestedTask } from "../types";
import { createId, getTodayString } from "../utils/dateAndStorage";

interface HelperViewProps {
  tasks: StudyTask[];
  messages: HelperMessage[];
  onUpdateMessages: (next: HelperMessage[]) => void;
  onAddSuggestedTask: (task: SuggestedTask) => Promise<boolean>;
}

const STARTER_PROMPTS = [
  "Help me plan my study time for today.",
  "Break down my most important task into small steps.",
  "Give me 3 calm tips to stay focused without burning out.",
  "How should I review for a test later this week?",
];

export function HelperView({
  tasks,
  messages,
  onUpdateMessages,
  onAddSuggestedTask,
}: HelperViewProps) {
  const [question, setQuestion] = useState("");
  const [includeTasks, setIncludeTasks] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [addedKeys, setAddedKeys] = useState<Record<string, boolean>>({});
  const [savingKeys, setSavingKeys] = useState<Record<string, boolean>>({});
  const [confirmClear, setConfirmClear] = useState(false);
  const [sideImgFailed, setSideImgFailed] = useState(false);

  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, isLoading]);

  const sendPrompt = async (rawPrompt: string) => {
    const trimmed = rawPrompt.trim();
    if (!trimmed || isLoading) return;

    setErrorMessage("");
    setLastFailedPrompt(null);

    const userMsg: HelperMessage = {
      id: createId("msg"),
      role: "user",
      text: trimmed,
      createdAt: new Date().toISOString(),
    };

    const nextMessages = [...messages, userMsg];
    onUpdateMessages(nextMessages);
    setQuestion("");
    setIsLoading(true);

    try {
      const historyPayload = messages.slice(-6).map((m) => ({
        role: m.role,
        text: m.text,
      }));

      const response = await fetch("/api/helper", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          includeTasks,
          today: getTodayString(),
          tasks: includeTasks
            ? tasks.map((t) => ({
                title: t.title,
                subject: t.subject,
                dueDate: t.dueDate,
                priority: t.priority,
                estimatedMinutes: t.estimatedMinutes,
                completed: t.completed,
              }))
            : [],
          history: historyPayload,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const message =
          typeof data?.error === "string" && data.error.trim()
            ? data.error
            : "Could not reach the study helper right now. Please try again.";
        throw new Error(message);
      }

      const assistantMsg: HelperMessage = {
        id: createId("msg"),
        role: "assistant",
        text: typeof data?.reply === "string" ? data.reply : "Here is a helpful place to start.",
        suggestedTasks: Array.isArray(data?.suggestedTasks) ? data.suggestedTasks : [],
        createdAt: new Date().toISOString(),
      };

      onUpdateMessages([...nextMessages, assistantMsg]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Something went wrong. Please try again.";
      setErrorMessage(msg);
      setLastFailedPrompt(trimmed);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendPrompt(question);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void sendPrompt(question);
    }
  };

  const handleSaveSuggestion = async (msgId: string, index: number, suggestion: SuggestedTask) => {
    const key = `${msgId}-${index}`;
    if (addedKeys[key] || savingKeys[key]) return;
    setSavingKeys((prev) => ({ ...prev, [key]: true }));
    try {
      const ok = await onAddSuggestedTask(suggestion);
      if (ok) {
        setAddedKeys((prev) => ({ ...prev, [key]: true }));
      }
    } finally {
      setSavingKeys((prev) => ({ ...prev, [key]: false }));
    }
  };

  const openTaskCount = tasks.filter((t) => !t.completed).length;

  return (
    <div className="space-y-7">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl sm:text-4xl font-bold text-ink tracking-tight">Ask the Helper</h1>
          <p className="mt-2 text-lg text-ink-muted max-w-[60ch]">
            Get calm, step-by-step study plans, break down big assignments, or ask a quick question.
          </p>
        </div>

        {messages.length > 0 && (
          <div className="flex items-center gap-2 shrink-0">
            {confirmClear ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateMessages([]);
                    setErrorMessage("");
                    setLastFailedPrompt(null);
                    setConfirmClear(false);
                  }}
                  className="min-h-[48px] px-5 rounded-xl bg-danger text-white text-base font-semibold hover:bg-[#931c23] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-danger/30"
                >
                  Confirm Clear
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="min-h-[48px] px-5 rounded-xl bg-surface-soft text-ink text-base font-semibold hover:bg-surface-hover transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/25"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-2 min-h-[48px] px-5 rounded-xl bg-surface-soft hover:bg-surface-hover text-ink text-base font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/25"
              >
                <RotateCcw className="w-4 h-4" />
                Start Fresh
              </button>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Helper Area */}
        <section className="lg:col-span-8 flex flex-col rounded-2xl bg-surface border border-line overflow-hidden min-h-[540px]">
          <div className="flex-1 p-6 sm:p-7 space-y-6 overflow-y-auto max-h-[60vh]">
            {messages.length === 0 ? (
              <div className="space-y-6 py-4">
                <div className="space-y-2">
                  <h2 className="text-2xl font-semibold text-ink">What would help you most right now?</h2>
                  <p className="text-lg text-ink-muted">
                    Choose a starter question below, or type your own in the box.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendPrompt(prompt)}
                      disabled={isLoading}
                      className="text-left min-h-[72px] p-5 rounded-xl bg-canvas hover:bg-surface-soft border border-line text-lg font-medium text-ink leading-snug transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/25 disabled:opacity-60"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => {
                const isUser = msg.role === "user";
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                  >
                    <p className="text-sm font-semibold text-ink-muted mb-1.5 px-1">
                      {isUser ? "You" : "Study Helper"}
                    </p>
                    <div
                      className={`max-w-[92%] sm:max-w-[85%] rounded-2xl px-6 py-4 text-lg leading-relaxed whitespace-pre-line ${
                        isUser
                          ? "bg-brand-soft text-ink"
                          : "bg-canvas border border-line text-ink"
                      }`}
                    >
                      {msg.text}
                    </div>

                    {!isUser && msg.suggestedTasks && msg.suggestedTasks.length > 0 && (
                      <div className="mt-3 w-full max-w-[92%] sm:max-w-[85%] space-y-2.5">
                        <p className="text-base font-semibold text-ink-muted px-1">
                          Save any step straight to My Tasks:
                        </p>
                        <ul className="divide-y divide-line rounded-xl border border-line bg-surface overflow-hidden">
                          {msg.suggestedTasks.map((suggestion, idx) => {
                            const key = `${msg.id}-${idx}`;
                            const added = Boolean(addedKeys[key]);
                            const saving = Boolean(savingKeys[key]);
                            return (
                              <li
                                key={key}
                                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4"
                              >
                                <div className="min-w-0">
                                  <p className="text-base font-semibold text-ink">
                                    {suggestion.title}
                                  </p>
                                  <p className="text-sm text-ink-muted mt-0.5">
                                    {suggestion.subject} · {suggestion.estimatedMinutes} min
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  disabled={added || saving}
                                  onClick={() => void handleSaveSuggestion(msg.id, idx, suggestion)}
                                  className={`inline-flex items-center justify-center gap-2 min-h-[46px] px-4 rounded-xl text-base font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/25 disabled:opacity-70 ${
                                    added
                                      ? "bg-done-soft text-done cursor-default"
                                      : "bg-surface-soft hover:bg-surface-hover text-brand"
                                  }`}
                                >
                                  {added ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                                  {added ? "Added" : saving ? "Saving..." : "Add to My Tasks"}
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {isLoading && (
              <div className="flex flex-col items-start">
                <p className="text-sm font-semibold text-ink-muted mb-1.5 px-1">Study Helper</p>
                <div className="rounded-2xl bg-canvas border border-line px-6 py-4 text-lg text-ink-muted">
                  Thinking through a calm plan for you...
                </div>
              </div>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="rounded-xl bg-danger-soft border border-danger/20 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <p className="text-base font-medium text-danger">{errorMessage}</p>
                {lastFailedPrompt && (
                  <button
                    type="button"
                    onClick={() => void sendPrompt(lastFailedPrompt)}
                    className="min-h-[44px] px-4 rounded-xl bg-white text-danger text-base font-semibold border border-danger/30 hover:bg-danger-soft transition-colors whitespace-nowrap shrink-0"
                  >
                    Try Again
                  </button>
                )}
              </div>
            )}

            <div ref={endRef} />
          </div>

          <form onSubmit={handleSubmit} className="border-t border-line bg-canvas/50 p-5 sm:p-6 space-y-4">
            <label className="flex items-center gap-3 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeTasks}
                onChange={(e) => setIncludeTasks(e.target.checked)}
                className="w-5 h-5 rounded accent-brand shrink-0"
              />
              <span className="text-base text-ink">
                Share my {openTaskCount} open {openTaskCount === 1 ? "task" : "tasks"} so the helper can personalize advice
              </span>
            </label>

            <div className="flex flex-col sm:flex-row gap-3">
              <textarea
                rows={2}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={handleKeyDown}
                maxLength={2000}
                placeholder="Ask a study question or paste a task you want to break down..."
                aria-label="Ask the study helper"
                className="flex-1 min-h-[60px] p-4 rounded-xl border border-line-strong bg-white text-lg text-ink placeholder:text-ink-muted/75 resize-none focus-visible:outline-none focus-visible:border-brand focus-visible:ring-4 focus-visible:ring-brand/20"
              />
              <button
                type="submit"
                disabled={isLoading || !question.trim()}
                className="inline-flex items-center justify-center gap-2.5 min-h-[60px] px-7 rounded-xl bg-brand hover:bg-brand-hover text-white text-lg font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/30"
              >
                <Send className="w-5 h-5" />
                Send
              </button>
            </div>
          </form>
        </section>

        {/* Quiet Side Card */}
        <aside className="lg:col-span-4 space-y-5">
          <div className="rounded-2xl bg-surface border border-line overflow-hidden">
            <div className="aspect-[4/3] bg-surface-soft overflow-hidden">
              {!sideImgFailed ? (
                <img
                  src="/src/assets/images/helper_study_calm_1798776014002.jpg"
                  alt="Neatly stacked blue and off-white linen notebooks beside a glass of water"
                  referrerPolicy="no-referrer"
                  onError={() => setSideImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#d9eaf8] to-[#edf4fb]">
                  <BookOpen className="w-10 h-10 text-brand" />
                </div>
              )}
            </div>
            <div className="p-6 space-y-3">
              <h2 className="text-xl font-semibold text-ink">Quick Ways to Use the Helper</h2>
              <ul className="space-y-2.5 text-base text-ink-muted leading-relaxed">
                <li>Turn a stressful assignment into 3 small, doable steps.</li>
                <li>Build a calm schedule around the time you actually have today.</li>
                <li>Get a plain-language explanation when a topic feels confusing.</li>
              </ul>
            </div>
          </div>

          <div className="rounded-2xl bg-surface border border-line p-6 space-y-3">
            <h2 className="text-lg font-semibold text-ink">Try a Quick Prompt</h2>
            <div className="flex flex-col gap-2">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={`side-${prompt}`}
                  type="button"
                  disabled={isLoading}
                  onClick={() => void sendPrompt(prompt)}
                  className="text-left min-h-[48px] px-4 py-2.5 rounded-xl bg-surface-soft hover:bg-surface-hover text-base font-medium text-ink transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/25"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
