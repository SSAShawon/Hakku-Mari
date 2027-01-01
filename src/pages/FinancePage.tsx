import React, { useMemo, useState } from 'react';
import { Edit3, Plus, Trash2 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useUniverse } from '../hooks/useUniverse';
import {
  calculateFinanceTotals,
  convertFromBdt,
  convertToBdt,
  formatMoney,
  toMinorUnits,
  fromMinorUnits,
} from '../services/calculations';
import type { Transaction } from '../types/universe';
import {
  ConfirmDialog,
  ModalDialog,
  PageHeader,
  ProgressBar,
  SectionTitle,
  SegmentedTabs,
  SurfaceCard,
} from '../components/ui/BotanicalUI';

const DREAMSCAPE_CHART_COLORS = ['#6D5D9B', '#9DBCD0', '#D8A9BD', '#A8C7B7', '#4E728A', '#A99ACD'];

export function FinancePage() {
  const { state, todayKey, saveTransaction, deleteTransaction, contributeSavings } = useUniverse();
  const currency = state.settings.currency;

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null);
  const [typeFilter, setTypeFilter] = useState<'all' | 'income' | 'expense'>('all');

  const [title, setTitle] = useState('');
  const [type, setType] = useState<'income' | 'expense'>('expense');
  const [category, setCategory] = useState('Food');
  const [amountInput, setAmountInput] = useState('');
  const [date, setDate] = useState(todayKey);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  const totals = useMemo(
    () => calculateFinanceTotals(state.finance.transactions),
    [state.finance.transactions]
  );

  const spendingByCategory = useMemo(() => {
    const mapMinor: Record<string, number> = {};
    for (const tx of state.finance.transactions) {
      if (tx.type !== 'expense') continue;
      mapMinor[tx.category] = (mapMinor[tx.category] ?? 0) + toMinorUnits(tx.amountBdt);
    }
    return Object.entries(mapMinor).map(([name, minor]) => ({
      name,
      amountBdt: fromMinorUnits(minor),
      display: convertFromBdt(fromMinorUnits(minor), currency),
    }));
  }, [state.finance.transactions, currency]);

  const filteredTx = useMemo(
    () =>
      [...state.finance.transactions]
        .filter((t) => (typeFilter === 'all' ? true : t.type === typeFilter))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [state.finance.transactions, typeFilter]
  );

  const cashflowChart = useMemo(
    () => [
      { label: 'Income', value: convertFromBdt(totals.incomeBdt, currency) },
      { label: 'Expenses', value: convertFromBdt(totals.expenseBdt, currency) },
      { label: 'Balance', value: Math.max(0, convertFromBdt(totals.balanceBdt, currency)) },
    ],
    [totals, currency]
  );

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setType('expense');
    setCategory('Food');
    setAmountInput('');
    setDate(todayKey);
    setNotes('');
    setError('');
    setModalOpen(true);
  };

  const openEdit = (tx: Transaction) => {
    setEditing(tx);
    setTitle(tx.title);
    setType(tx.type);
    setCategory(tx.category);
    setAmountInput(String(convertFromBdt(tx.amountBdt, currency)));
    setDate(tx.date);
    setNotes(tx.notes ?? '');
    setError('');
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(amountInput);
    if (!title.trim() || !Number.isFinite(numeric) || numeric <= 0) {
      setError('Enter a valid description and positive amount.');
      return;
    }
    saveTransaction({
      id: editing?.id,
      title: title.trim(),
      type,
      category,
      amountBdt: convertToBdt(numeric, currency),
      date,
      notes: notes.trim() || undefined,
    });
    setModalOpen(false);
  };

  return (
    <div className="space-y-9 md:space-y-11">
      <PageHeader
        eyebrow={`Personal ledger · ${currency}`}
        title="My Finance"
        subtitle="A calm view of inflows, daily spending, quiet allowances, and future reserves."
        action={
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-midnight text-cloud text-xs font-medium hover:bg-plum dark:bg-[#9DBCD0] dark:text-[#141326] transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Record entry
          </button>
        }
      />

      {/* Summary Band with soft atmospheric dividers */}
      <section className="grid grid-cols-1 sm:grid-cols-3 border-y border-midnight/12 dark:border-[#F0EDF6]/12 divide-y sm:divide-y-0 sm:divide-x divide-midnight/10 dark:divide-[#F0EDF6]/10">
        {[
          {
            label: 'Total inflows',
            value: formatMoney(totals.incomeBdt, currency),
            note: `${state.finance.transactions.filter((t) => t.type === 'income').length} credits recorded`,
          },
          {
            label: 'Total outflows',
            value: formatMoney(totals.expenseBdt, currency),
            note: `${state.finance.transactions.filter((t) => t.type === 'expense').length} expenses recorded`,
          },
          {
            label: 'Available reserve',
            value: formatMoney(totals.balanceBdt, currency),
            note: `Safe decimal math · ${currency}`,
          },
        ].map((item) => (
          <div key={item.label} className="py-5 sm:px-6 first:sm:pl-0 last:sm:pr-0">
            <span className="block specimen-label text-ink-muted dark:text-[#C3BFD4]">{item.label}</span>
            <span className="block mt-2 font-serif-display text-4xl text-midnight dark:text-[#F0EDF6] tabular-nums leading-none">
              {item.value}
            </span>
            <span className="block mt-2 font-mono text-[10.5px] text-ink-muted dark:text-[#9893B0]">
              {item.note}
            </span>
          </div>
        ))}
      </section>

      {/* Ledger Charts */}
      <div className="grid lg:grid-cols-12 gap-8">
        <section className="lg:col-span-6">
          <SectionTitle index="Distribution" title="Spending by category" meta={`Measured in ${currency}`} />
          <SurfaceCard className="p-5">
            {spendingByCategory.length === 0 ? (
              <div className="h-[240px] flex items-center justify-center px-6 text-center">
                <p className="text-xs text-ink-muted dark:text-[#C3BFD4]">
                  No expenses recorded yet. Add a ledger entry to see spending by category.
                </p>
              </div>
            ) : (
              <div className="h-[240px] flex flex-col sm:flex-row items-center gap-4">
                <div className="w-full sm:w-1/2 h-[220px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={spendingByCategory}
                        dataKey="display"
                        nameKey="name"
                        innerRadius={56}
                        outerRadius={86}
                        paddingAngle={2}
                        stroke="none"
                      >
                        {spendingByCategory.map((_, i) => (
                          <Cell key={i} fill={DREAMSCAPE_CHART_COLORS[i % DREAMSCAPE_CHART_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(val: unknown) => [Number(val).toFixed(2), currency]} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <ul className="w-full sm:w-1/2 divide-y divide-midnight/8 dark:divide-[#F0EDF6]/8 text-xs">
                  {spendingByCategory.map((item, i) => (
                    <li key={item.name} className="py-1.5 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-midnight dark:text-[#F0EDF6]">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: DREAMSCAPE_CHART_COLORS[i % DREAMSCAPE_CHART_COLORS.length] }}
                        />
                        {item.name}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-ink-muted dark:text-[#C3BFD4]">
                        {formatMoney(item.amountBdt, currency)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </SurfaceCard>
        </section>

        <section className="lg:col-span-6">
          <SectionTitle index="Summary" title="Cashflow snapshot" meta="Inflows vs outflows vs reserve" />
          <SurfaceCard className="p-5">
            {state.finance.transactions.length === 0 ? (
              <div className="h-[240px] flex items-center justify-center px-6 text-center">
                <p className="text-xs text-ink-muted dark:text-[#C3BFD4]">
                  No cashflow recorded yet. Your inflows, outflows, and reserve will appear here once you add entries.
                </p>
              </div>
            ) : (
              <div className="h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={cashflowChart} margin={{ top: 10, right: 12, left: 4, bottom: 0 }}>
                    <CartesianGrid stroke="rgba(169,154,205,0.16)" vertical={false} strokeDasharray="3 3" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#7B7793' }} axisLine={false} tickLine={false} />
                    <YAxis
                      width={46}
                      tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
                      tick={{ fontSize: 11, fill: '#7B7793' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip formatter={(val: unknown) => [Number(val).toLocaleString(), currency]} />
                    <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={52}>
                      <Cell fill="#84AEA2" />
                      <Cell fill="#D8A9BD" />
                      <Cell fill="#A99ACD" />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </SurfaceCard>
        </section>
      </div>

      {/* Budgets & Savings Reserves */}
      <div className="grid lg:grid-cols-12 gap-9 lg:gap-12">
        <section className="lg:col-span-6">
          <SectionTitle index="Allowances" title="Monthly budgets" meta="Category spending against calm limits" />
          <div className="space-y-4">
            {state.finance.budgets.length === 0 && (
              <p className="text-xs text-ink-muted dark:text-[#C3BFD4]">
                No monthly budgets configured yet. Budget limits you set will appear here.
              </p>
            )}
            {state.finance.budgets.map((b) => {
              const spentMinor = state.finance.transactions
                .filter((t) => t.type === 'expense' && t.category === b.category)
                .reduce((acc, t) => acc + toMinorUnits(t.amountBdt), 0);
              const spentBdt = fromMinorUnits(spentMinor);
              const pct = b.monthlyLimitBdt > 0 ? Math.round((spentBdt / b.monthlyLimitBdt) * 100) : 0;
              return (
                <div key={b.id} className="space-y-1.5 pb-3 border-b border-midnight/10 dark:border-[#F0EDF6]/10">
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="font-serif-display text-lg text-midnight dark:text-[#F0EDF6]">{b.category}</span>
                    <span className="font-mono text-[11px] tabular-nums text-ink-muted dark:text-[#C3BFD4]">
                      {formatMoney(spentBdt, currency)} / {formatMoney(b.monthlyLimitBdt, currency)}
                    </span>
                  </div>
                  <ProgressBar value={pct} tone={pct > 90 ? 'blush' : 'sage'} />
                </div>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-6">
          <SectionTitle index="Reserves" title="Savings goals" meta="Steady cushions for peace of mind" />
          <div className="space-y-4">
            {state.finance.savingsGoals.length === 0 && (
              <p className="text-xs text-ink-muted dark:text-[#C3BFD4]">
                No savings goals yet. Your reserves will appear here once savings goals are added.
              </p>
            )}
            {state.finance.savingsGoals.map((g) => {
              const pct = Math.min(100, Math.round((g.savedBdt / Math.max(1, g.targetBdt)) * 100));
              return (
                <div key={g.id} className="space-y-2 pb-3 border-b border-midnight/10 dark:border-[#F0EDF6]/10">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-serif-display text-lg text-midnight dark:text-[#F0EDF6] truncate">{g.title}</span>
                    <button
                      type="button"
                      onClick={() => contributeSavings(g.id, 5000)}
                      className="specimen-label text-lavender-deep hover:text-midnight dark:text-[#9DBCD0] dark:hover:text-[#F0EDF6] underline underline-offset-4 whitespace-nowrap cursor-pointer"
                    >
                      + Add {formatMoney(5000, currency)}
                    </button>
                  </div>
                  <p className="font-mono text-[11px] text-ink-muted dark:text-[#C3BFD4] tabular-nums">
                    {formatMoney(g.savedBdt, currency)} of {formatMoney(g.targetBdt, currency)} · {pct}%
                  </p>
                  <ProgressBar value={pct} tone="lavender" />
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Transaction Ledger Table */}
      <section className="overflow-x-auto">
        <SectionTitle
          index="Entries"
          title="Transaction ledger"
          meta={`${state.finance.transactions.length} recorded`}
          action={
            <SegmentedTabs
              options={[
                { value: 'all', label: 'All' },
                { value: 'income', label: 'Inflows' },
                { value: 'expense', label: 'Outflows' },
              ]}
              value={typeFilter}
              onChange={setTypeFilter}
              ariaLabel="Filter transactions"
            />
          }
        />
        <table className="w-full min-w-[600px] text-left border-collapse border-t border-midnight/14 dark:border-[#F0EDF6]/14">
          <thead>
            <tr className="border-b border-midnight/14 dark:border-[#F0EDF6]/14">
              <th className="py-3 pr-4 specimen-label text-ink-muted dark:text-[#C3BFD4] font-normal">Date</th>
              <th className="py-3 pr-4 specimen-label text-ink-muted dark:text-[#C3BFD4] font-normal">Description</th>
              <th className="py-3 pr-4 specimen-label text-ink-muted dark:text-[#C3BFD4] font-normal">Account</th>
              <th className="py-3 pr-4 specimen-label text-ink-muted dark:text-[#C3BFD4] font-normal text-right">Amount</th>
              <th className="py-3 specimen-label text-ink-muted dark:text-[#C3BFD4] font-normal text-right">Edit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-midnight/10 dark:divide-[#F0EDF6]/10 border-b border-midnight/14 dark:border-[#F0EDF6]/14">
            {filteredTx.length === 0 && (
              <tr>
                <td colSpan={5} className="py-8 text-center text-xs text-ink-muted dark:text-[#C3BFD4]">
                  {state.finance.transactions.length === 0
                    ? 'No ledger entries yet. Use Record entry to add your first transaction.'
                    : 'No entries match this filter.'}
                </td>
              </tr>
            )}
            {filteredTx.map((tx) => (
              <tr key={tx.id} className="hover:bg-lavender/8 dark:hover:bg-[#1F1E37]/65 transition-colors">
                <td className="py-3 pr-4 font-mono text-[11px] text-ink-muted dark:text-[#C3BFD4] tabular-nums">{tx.date}</td>
                <td className="py-3 pr-4 font-serif-display text-lg text-midnight dark:text-[#F0EDF6]">{tx.title}</td>
                <td className="py-3 pr-4 text-xs text-ink-soft dark:text-[#C3BFD4]">{tx.category}</td>
                <td
                  className={`py-3 pr-4 text-right font-mono text-xs tabular-nums ${
                    tx.type === 'income'
                      ? 'text-mint-deep font-medium dark:text-[#A8C7B7]'
                      : 'text-rose-deep dark:text-[#D8A9BD]'
                  }`}
                >
                  {tx.type === 'income' ? '+' : '−'}
                  {formatMoney(tx.amountBdt, currency, true)}
                </td>
                <td className="py-3 text-right">
                  <div className="inline-flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => openEdit(tx)}
                      aria-label={`Edit ${tx.title}`}
                      className="p-1.5 text-ink-muted hover:text-midnight dark:text-[#C3BFD4] dark:hover:text-[#F0EDF6] cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(tx)}
                      aria-label={`Delete ${tx.title}`}
                      className="p-1.5 text-ink-muted hover:text-rose-deep dark:text-[#C3BFD4] dark:hover:text-[#D8A9BD] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <ModalDialog open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Amend entry' : 'Record entry'}>
        <form onSubmit={handleSave} className="space-y-4">
          {error && (
            <p className="text-xs text-rose-deep dark:text-[#D8A9BD] border border-rose-deep/35 bg-misty-rose/15 px-3 py-2 rounded-lg">
              {error}
            </p>
          )}
          <div>
            <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">Description</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-lg px-3 py-2 text-sm bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">Type</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as 'income' | 'expense')}
                className="w-full rounded-lg px-3 py-2 text-sm bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
              >
                <option value="expense">Expense</option>
                <option value="income">Income</option>
              </select>
            </div>
            <div>
              <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">Amount ({currency})</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full rounded-lg px-3 py-2 text-sm bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] tabular-nums"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">Account</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg px-3 py-2 text-sm bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
              >
                {['Food', 'Dining', 'Housing', 'Utilities', 'Transport', 'Learning', 'Savings', 'Salary', 'Side Craft'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">Date</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full font-mono rounded-lg px-3 py-2 text-sm bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] tabular-nums"
              />
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-3 border-t border-midnight/10 dark:border-[#F0EDF6]/10">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-midnight/18 text-xs font-medium text-midnight dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg text-xs font-medium bg-midnight text-cloud dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer"
            >
              Save entry
            </button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteTransaction(deleteTarget.id)}
        title="Remove ledger entry?"
        message={`Delete "${deleteTarget?.title ?? ''}" from your ledger?`}
        confirmLabel="Remove"
      />
    </div>
  );
}
