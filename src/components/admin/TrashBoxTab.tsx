import React, { useMemo, useState } from 'react';
import { Loader2, RotateCcw, Trash2 } from 'lucide-react';
import type { AdminRole, LandingPage, TrashItem, TrashItemType } from '../../types';
import { TransitionOverlay, useTransitionFeedback } from '../TransitionLoader';
import { ConfirmActionModal } from './ConfirmActionModal';

interface TrashBoxTabProps {
  items: TrashItem[];
  currentRole: AdminRole;
  authToken: string;
  onRestored: (
    trashId: string,
    result: { restoredType: TrashItemType; data: unknown; pages?: LandingPage[] }
  ) => void;
  onPermanentlyDeleted: (trashId: string) => void;
}

const TYPE_LABELS: Record<TrashItemType, { label: string; badgeClass: string }> = {
  order: {
    label: 'অর্ডার',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  page: {
    label: 'ল্যান্ডিং পেজ',
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200',
  },
  'team-user': {
    label: 'টিম মেম্বার',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
  },
};

export const TrashBoxTab: React.FC<TrashBoxTabProps> = ({
  items,
  currentRole,
  authToken,
  onRestored,
  onPermanentlyDeleted,
}) => {
  const [typeFilter, setTypeFilter] = useState<'all' | TrashItemType>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmPermanentItem, setConfirmPermanentItem] = useState<TrashItem | null>(
    null
  );
  const [notice, setNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const {
    transitionActive,
    transitionAccent,
    triggerTransition,
  } = useTransitionFeedback('#111827');

  const allowedTypes = useMemo(() => {
    const list: TrashItemType[] = ['order'];
    if (currentRole === 'owner' || currentRole === 'admin' || currentRole === 'co-admin') {
      list.push('page');
    }
    if (currentRole === 'owner') {
      list.push('team-user');
    }
    return list;
  }, [currentRole]);

  const filtered = useMemo(() => {
    if (typeFilter === 'all') return items;
    return items.filter((item) => item.type === typeFilter);
  }, [items, typeFilter]);

  const handleRestore = async (item: TrashItem) => {
    setBusyId(item.id);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/trash/${item.id}/restore`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: 'error',
          text: data.error || 'আনডু করতে সমস্যা হয়েছে।',
        });
        return;
      }
      onRestored(item.id, {
        restoredType: item.type,
        data: data.order || data.page || data.user,
        pages: Array.isArray(data.pages) ? (data.pages as LandingPage[]) : undefined,
      });
      setNotice({
        type: 'success',
        text: `“${item.title}” সফলভাবে আনডু করে আগের জায়গায় ফিরিয়ে আনা হয়েছে।`,
      });
    } catch {
      setNotice({ type: 'error', text: 'নেটওয়ার্ক সমস্যার কারণে আনডু করা যায়নি।' });
    } finally {
      setBusyId(null);
    }
  };

  const handlePermanentDelete = async () => {
    if (!confirmPermanentItem) return;
    const target = confirmPermanentItem;
    setBusyId(target.id);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/trash/${target.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) {
        const data = await res.json();
        setNotice({
          type: 'error',
          text: data.error || 'স্থায়ীভাবে ডিলিট করা যায়নি।',
        });
        return;
      }
      onPermanentlyDeleted(target.id);
      setConfirmPermanentItem(null);
      setNotice({
        type: 'success',
        text: `“${target.title}” ডিলিট বক্স থেকে স্থায়ীভাবে মুছে ফেলা হয়েছে।`,
      });
    } catch {
      setNotice({ type: 'error', text: 'নেটওয়ার্ক সমস্যা হয়েছে।' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-baseline gap-2.5">
          <h2 className="text-xl font-bold text-neutral-900">
            ডিলিট বক্স
          </h2>
          <span className="text-xs font-semibold text-neutral-500 tabular-nums">
            {items.length}টি
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-neutral-100 rounded-xl">
          <button
            type="button"
            onClick={() => {
              if (typeFilter === 'all') return;
              triggerTransition({
                durationMs: 140,
                onSwitch: () => setTypeFilter('all'),
              });
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              typeFilter === 'all'
                ? 'bg-white text-neutral-900 shadow-xs'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            সব ({items.length})
          </button>
          {allowedTypes.map((typeKey) => {
            const count = items.filter((i) => i.type === typeKey).length;
            return (
              <button
                key={typeKey}
                type="button"
                onClick={() => {
                  if (typeFilter === typeKey) return;
                  triggerTransition({
                    durationMs: 140,
                    onSwitch: () => setTypeFilter(typeKey),
                  });
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  typeFilter === typeKey
                    ? 'bg-white text-neutral-900 shadow-xs'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                {TYPE_LABELS[typeKey].label} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-xl px-4 py-3 text-xs sm:text-sm font-medium border ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {notice.text}
        </div>
      )}

      <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <div className="w-11 h-11 rounded-2xl bg-neutral-100 text-neutral-400 flex items-center justify-center mx-auto">
              <Trash2 className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-neutral-700">
              ডিলিট বক্স খালি আছে
            </p>
          </div>
        ) : (
          <div className="divide-y divide-neutral-200">
            {filtered.map((item) => {
              const meta = TYPE_LABELS[item.type];
              const isBusy = busyId === item.id;
              return (
                <div
                  key={item.id}
                  className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 hover:bg-neutral-50/60 transition-colors"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-semibold text-neutral-500">
                        {meta.label}
                      </span>
                      <span aria-hidden="true" className="text-neutral-300">
                        ·
                      </span>
                      <span className="font-bold text-sm text-neutral-900 truncate">
                        {item.title}
                      </span>
                    </div>
                    <p className="text-xs text-neutral-600 truncate">
                      {item.subtitle}
                    </p>
                    <div className="text-[11px] text-neutral-400 font-mono-tabular">
                      ডিলিট হয়েছে:{' '}
                      {new Date(item.deletedAt).toLocaleString('en-GB', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      · {item.deletedBy}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleRestore(item)}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      {isBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="w-3.5 h-3.5" />
                      )}
                      <span>{isBusy ? 'ফিরানো হচ্ছে...' : 'আনডু (ফিরিয়ে আনুন)'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setConfirmPermanentItem(item)}
                      className="px-3 py-2 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>স্থায়ীভাবে মুছুন</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmActionModal
        open={Boolean(confirmPermanentItem)}
        title="ডিলিট বক্স থেকে স্থায়ীভাবে মুছবেন?"
        itemLabel={confirmPermanentItem?.title}
        description="সতর্কতা: ডিলিট বক্স থেকে স্থায়ীভাবে মুছে দিলে এটি আর কোনোভাবেই ফিরিয়ে আনা যাবে না।"
        confirmLabel="হ্যাঁ, স্থায়ীভাবে মুছুন"
        permanent
        busy={Boolean(confirmPermanentItem && busyId === confirmPermanentItem.id)}
        onCancel={() => setConfirmPermanentItem(null)}
        onConfirm={handlePermanentDelete}
      />
      <TransitionOverlay
        visible={transitionActive || Boolean(busyId)}
        accentColor={transitionAccent}
      />
    </div>
  );
};
