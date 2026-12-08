import { useCallback, useEffect, useState } from "react";
import {
  dialysisScheduleService,
  type DialysisScheduleEntry,
  type DialysisScheduleInput,
} from "../../services/api";
import { PageSkeleton } from "../ui/Skeleton";
import Modal from "../ui/Modal";
import { apiErrorMessage } from "./ReadingFormModal";

const formatScheduleDate = (isoDate: string): string => {
  const [y, m, d] = isoDate.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

const formatScheduleTime = (time: string): string => {
  const [hours, minutes] = time.split(":").map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return time;
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
};

const sessionDate = (entry: Pick<DialysisScheduleEntry, "next_date" | "time">): Date | null => {
  const [y, m, d] = entry.next_date.split("-").map(Number);
  const [hours, minutes] = (entry.time || "00:00").split(":").map(Number);
  if (![y, m, d, hours, minutes].every(Number.isFinite)) return null;
  return new Date(y, m - 1, d, hours, minutes, 0, 0);
};

const formatHoursBetween = (
  from: Pick<DialysisScheduleEntry, "next_date" | "time">,
  to: Pick<DialysisScheduleEntry, "next_date" | "time">,
): string => {
  const start = sessionDate(from);
  const end = sessionDate(to);
  if (!start || !end) return "";
  const hours = Math.max(0, Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60)));
  return hours === 1 ? "1 hour later" : `${hours} hours later`;
};

const todayIso = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const nowTimeIso = (): string => {
  const now = new Date();
  const h = String(now.getHours()).padStart(2, "0");
  const m = String(now.getMinutes()).padStart(2, "0");
  return `${h}:${m}`;
};

const sessionKey = (entry: Pick<DialysisScheduleEntry, "next_date" | "time">): string =>
  `${entry.next_date}T${entry.time || "00:00"}`;

const emptyForm = (): DialysisScheduleInput => ({
  next_date: todayIso(),
  time: "09:00",
  notes: "",
});

const DialysisScheduleTab = () => {
  const [entries, setEntries] = useState<DialysisScheduleEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<DialysisScheduleEntry | null>(null);
  const [form, setForm] = useState<DialysisScheduleInput>(emptyForm);

  const load = useCallback(async () => {
    try {
      const res = await dialysisScheduleService.list();
      setEntries(res.data || []);
      setError(null);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not load dialysis schedule"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm());
    setError(null);
    setFormOpen(true);
  };

  const openEdit = (entry: DialysisScheduleEntry) => {
    setEditing(entry);
    setForm({
      next_date: entry.next_date,
      time: entry.time || "09:00",
      notes: entry.notes || "",
    });
    setError(null);
    setFormOpen(true);
  };

  const closeForm = () => {
    if (saving) return;
    setFormOpen(false);
    setEditing(null);
  };

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !form.next_date || !form.time) return;
    setSaving(true);
    setError(null);
    const payload: DialysisScheduleInput = {
      next_date: form.next_date,
      // Browsers may emit HH:MM:SS; API expects HH:MM.
      time: form.time.slice(0, 5),
      notes: form.notes?.trim() ? form.notes.trim() : null,
    };
    try {
      if (editing) {
        await dialysisScheduleService.update(editing.id, payload);
      } else {
        await dialysisScheduleService.create(payload);
      }
      setFormOpen(false);
      setEditing(null);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, editing ? "Could not update entry" : "Could not add entry"));
    } finally {
      setSaving(false);
    }
  };

  const removeEntry = async (entry: DialysisScheduleEntry) => {
    if (saving) return;
    const label = `${formatScheduleDate(entry.next_date)} at ${formatScheduleTime(entry.time)}`;
    const confirmed = window.confirm(`Delete dialysis on ${label}?`);
    if (!confirmed) return;
    setSaving(true);
    setError(null);
    try {
      await dialysisScheduleService.remove(entry.id);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not delete entry"));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <PageSkeleton cards={2} />;

  const nowKey = `${todayIso()}T${nowTimeIso()}`;
  const upcoming = entries.filter((e) => sessionKey(e) >= nowKey);
  const past = entries.filter((e) => sessionKey(e) < nowKey);
  // Keep upcoming soonest-first; park completed sessions under them.
  const displayEntries = [...upcoming, ...past];
  const nextUpcoming = upcoming[0] ?? null;
  const previousBeforeNext =
    nextUpcoming && past.length > 0 ? past[past.length - 1] : null;
  const previousById = new Map<string, DialysisScheduleEntry | null>();
  for (let i = 0; i < entries.length; i += 1) {
    previousById.set(entries[i].id, i > 0 ? entries[i - 1] : null);
  }

  return (
    <div className="space-y-4 max-w-2xl mx-auto">
      {nextUpcoming && (
        <section className="card-premium text-center" aria-labelledby="dialysis-next-heading">
          <p className="text-sm font-medium text-slate-500 mb-1">Next dialysis</p>
          <h2 id="dialysis-next-heading" className="text-2xl font-bold text-slate-800 tracking-tight">
            {formatScheduleDate(nextUpcoming.next_date)}
          </h2>
          <p className="text-lg font-semibold text-teal-700 mt-1">
            {formatScheduleTime(nextUpcoming.time)}
          </p>
          {previousBeforeNext && (
            <p className="text-sm font-medium text-slate-600 mt-2">
              {formatHoursBetween(previousBeforeNext, nextUpcoming)}
            </p>
          )}
          {nextUpcoming.notes && (
            <p className="text-sm text-slate-500 mt-2">{nextUpcoming.notes}</p>
          )}
        </section>
      )}

      <section className="card-premium" aria-labelledby="dialysis-list-heading">
        <div className="flex items-center justify-between mb-3 gap-3">
          <h3 id="dialysis-list-heading" className="font-semibold text-slate-800">Schedule</h3>
          <button type="button" onClick={openCreate} className="btn-primary text-sm py-2 px-3">
            Add date
          </button>
        </div>

        {error && !formOpen && (
          <p role="alert" className="text-sm text-red-500 mb-3">{error}</p>
        )}

        {entries.length === 0 ? (
          <p className="text-sm text-slate-500">
            No dialysis dates yet. Add your next session to keep track.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 -mx-1">
            {displayEntries.map((entry) => {
              const isNext = nextUpcoming?.id === entry.id;
              const isPast = sessionKey(entry) < nowKey;
              const previous = previousById.get(entry.id) ?? null;
              const hoursBetween = previous ? formatHoursBetween(previous, entry) : "";
              return (
                <li key={entry.id} className="flex items-start gap-3 px-1 py-3">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      isNext ? "bg-teal-50" : isPast ? "bg-slate-100" : "bg-sky-50"
                    }`}
                    aria-hidden="true"
                  >
                    <svg
                      className={`w-4 h-4 ${isNext ? "text-teal-600" : isPast ? "text-slate-400" : "text-sky-600"}`}
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={1.5}
                        d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
                      />
                    </svg>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className={`text-sm font-medium ${isPast ? "text-slate-500" : "text-slate-800"}`}>
                      {formatScheduleDate(entry.next_date)}
                      {isNext && (
                        <span className="ml-2 text-xs font-semibold text-teal-600">Next</span>
                      )}
                    </p>
                    <p className={`text-xs mt-0.5 ${isPast ? "text-slate-400" : "text-slate-600"}`}>
                      {formatScheduleTime(entry.time)}
                      {hoursBetween && (
                        <>
                          <span className="text-slate-400"> · </span>
                          <span className={isPast ? "text-slate-400" : "text-teal-700 font-medium"}>
                            {hoursBetween}
                          </span>
                        </>
                      )}
                    </p>
                    {entry.notes ? (
                      <p className="text-xs text-slate-500 mt-0.5 whitespace-pre-wrap">{entry.notes}</p>
                    ) : (
                      <p className="text-xs text-slate-400 mt-0.5">No note</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => openEdit(entry)}
                      className="text-xs font-medium text-teal-700 hover:underline px-2 py-1 disabled:opacity-60"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => removeEntry(entry)}
                      className="text-xs font-medium text-slate-400 hover:text-red-500 px-2 py-1 disabled:opacity-60"
                      aria-label={`Delete dialysis on ${formatScheduleDate(entry.next_date)} at ${formatScheduleTime(entry.time)}`}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {formOpen && (
        <Modal title={editing ? "Edit dialysis session" : "Add dialysis session"} onClose={closeForm} maxWidth="max-w-md">
          <form onSubmit={submitForm} className="p-5 space-y-4">
            <div>
              <label htmlFor="dialysis-date" className="block text-sm font-medium text-slate-700 mb-1.5">
                Date
              </label>
              <input
                id="dialysis-date"
                type="date"
                required
                value={form.next_date}
                onChange={(e) => setForm((prev) => ({ ...prev, next_date: e.target.value }))}
                className="input-premium w-full"
              />
            </div>
            <div>
              <label htmlFor="dialysis-time" className="block text-sm font-medium text-slate-700 mb-1.5">
                Time
              </label>
              <input
                id="dialysis-time"
                type="time"
                required
                value={form.time}
                onChange={(e) => setForm((prev) => ({ ...prev, time: e.target.value }))}
                className="input-premium w-full"
              />
            </div>
            <div>
              <label htmlFor="dialysis-notes" className="block text-sm font-medium text-slate-700 mb-1.5">
                Note <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <textarea
                id="dialysis-notes"
                rows={3}
                maxLength={1000}
                value={form.notes || ""}
                onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
                placeholder="e.g. morning slot, bring meds"
                className="input-premium w-full resize-y min-h-[5rem]"
              />
            </div>
            {error && formOpen && (
              <p role="alert" className="text-sm text-red-500">{error}</p>
            )}
            <div className="flex gap-2 justify-end pt-1">
              <button type="button" onClick={closeForm} disabled={saving} className="btn-secondary disabled:opacity-60">
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !form.next_date || !form.time}
                className="btn-primary disabled:opacity-60"
              >
                {saving ? "Saving…" : editing ? "Save" : "Add"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};

export default DialysisScheduleTab;
