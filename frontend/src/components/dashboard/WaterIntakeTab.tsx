import { useCallback, useEffect, useState } from "react";
import { waterIntakeService, type WaterHistoryDay, type WaterIntakeEntry, type WaterToday } from "../../services/api";
import { parseTimestamp } from "../../lib/dates";
import { PageSkeleton } from "../ui/Skeleton";
import { apiErrorMessage } from "./ReadingFormModal";

const PRESETS = [50, 100, 150] as const;

const formatTime = (timestamp: string) => {
  const date = parseTimestamp(timestamp);
  if (!date) return "";
  return date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
};

const formatDay = (isoDate: string) => {
  const [y, m, d] = isoDate.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
};

const WaterIntakeTab = () => {
  const [today, setToday] = useState<WaterToday | null>(null);
  const [history, setHistory] = useState<WaterHistoryDay[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [customMl, setCustomMl] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [todayRes, historyRes] = await Promise.all([
        waterIntakeService.today(),
        waterIntakeService.history(30),
      ]);
      setToday(todayRes.data);
      setHistory(historyRes.data.days || []);
      setError(null);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not load water intake"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const addAmount = async (amount_ml: number) => {
    if (saving || amount_ml < 1) return;
    setSaving(true);
    setError(null);
    try {
      await waterIntakeService.add(amount_ml);
      setCustomMl("");
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not save intake"));
    } finally {
      setSaving(false);
    }
  };

  const removeEntry = async (entry: WaterIntakeEntry) => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await waterIntakeService.remove(entry.id);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not remove entry"));
    } finally {
      setSaving(false);
    }
  };

  const submitCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Math.round(Number(customMl));
    if (!Number.isFinite(amount) || amount < 1) {
      setError("Enter an amount of at least 1 ml");
      return;
    }
    addAmount(amount);
  };

  if (loading) return <PageSkeleton cards={2} />;

  const totalMl = today?.total_ml ?? 0;
  const entries = today?.entries ?? [];
  const pastDays = history.filter((d) => d.date !== today?.date);

  return (
    <div className="space-y-4 max-w-2xl mx-auto">
      <section className="card-premium text-center" aria-labelledby="water-today-heading">
        <p className="text-sm font-medium text-slate-500 mb-1">Today&apos;s intake</p>
        <h2 id="water-today-heading" className="text-4xl font-bold text-slate-800 tracking-tight">
          {totalMl}
          <span className="text-lg font-semibold text-slate-400 ml-1.5">ml</span>
        </h2>
        <p className="text-xs text-slate-400 mt-2">
          Resets at midnight{today?.timezone ? ` (${today.timezone})` : ""}
        </p>
      </section>

      <section className="card-premium" aria-labelledby="water-add-heading">
        <h3 id="water-add-heading" className="font-semibold text-slate-800 mb-3">Add water</h3>
        <div className="grid grid-cols-3 gap-2 mb-4">
          {PRESETS.map((ml) => (
            <button
              key={ml}
              type="button"
              disabled={saving}
              onClick={() => addAmount(ml)}
              className="btn-secondary py-4 text-base font-semibold disabled:opacity-60"
            >
              +{ml} ml
            </button>
          ))}
        </div>
        <form onSubmit={submitCustom} className="flex gap-2">
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={5000}
            value={customMl}
            onChange={(e) => setCustomMl(e.target.value)}
            placeholder="Custom ml"
            className="input-premium flex-1"
            aria-label="Custom amount in millilitres"
          />
          <button type="submit" disabled={saving || !customMl} className="btn-primary disabled:opacity-60">
            Add
          </button>
        </form>
        {error && <p role="alert" className="text-sm text-red-500 mt-3">{error}</p>}
      </section>

      <section className="card-premium" aria-labelledby="water-entries-heading">
        <h3 id="water-entries-heading" className="font-semibold text-slate-800 mb-3">Today&apos;s log</h3>
        {entries.length === 0 ? (
          <p className="text-sm text-slate-500">No water logged yet today. Tap a quick amount above to start.</p>
        ) : (
          <ul className="divide-y divide-slate-100 -mx-1">
            {entries.map((entry) => (
              <li key={entry.id} className="flex items-center gap-3 px-1 py-3">
                <div className="w-9 h-9 rounded-xl bg-sky-50 flex items-center justify-center shrink-0" aria-hidden="true">
                  <svg className="w-4 h-4 text-sky-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 3.5c-3.5 4.5-6 7.7-6 10.5a6 6 0 0012 0c0-2.8-2.5-6-6-10.5z" />
                  </svg>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-slate-800">{entry.amount_ml} ml</p>
                  <p className="text-xs text-slate-400">{formatTime(entry.timestamp)}</p>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => removeEntry(entry)}
                  className="text-xs font-medium text-slate-400 hover:text-red-500 px-2 py-1"
                  aria-label={`Remove ${entry.amount_ml} ml entry`}
                >
                  Undo
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card-premium" aria-labelledby="water-history-heading">
        <h3 id="water-history-heading" className="font-semibold text-slate-800 mb-3">History</h3>
        {pastDays.length === 0 ? (
          <p className="text-sm text-slate-500">Past days will show here after midnight.</p>
        ) : (
          <ul className="divide-y divide-slate-100 -mx-1">
            {pastDays.map((day) => (
              <li key={day.date} className="flex items-center justify-between px-1 py-3">
                <div>
                  <p className="text-sm font-medium text-slate-800">{formatDay(day.date)}</p>
                  <p className="text-xs text-slate-400">
                    {day.count} {day.count === 1 ? "entry" : "entries"}
                  </p>
                </div>
                <p className="text-sm font-semibold text-slate-700">{day.total_ml} ml</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};

export default WaterIntakeTab;
