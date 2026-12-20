import { useCallback, useEffect, useState } from 'react';
import {
  db,
  auth,
  collection,
  doc,
  getDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  limit,
  serverTimestamp,
  buildFirestoreErrorInfo,
  OperationType,
} from '../lib/firebase';
import { REPORT_REASONS } from '../lib/moderation';
import { cn } from '../lib/utils';
import {
  Flag,
  RefreshCw,
  Trash2,
  CheckCircle2,
  Ban,
  AlertCircle,
  X,
} from 'lucide-react';

interface ModerationReport {
  id: string;
  reporterId: string;
  productId: string;
  productName: string;
  sellerId: string;
  reason: string;
  details?: string;
  status: 'open' | 'resolved_removed' | 'dismissed';
  resolutionNote?: string;
  reviewedBy?: string;
  reviewedAt?: { toDate?: () => Date } | null;
  createdAt?: { toDate?: () => Date } | null;
}

const REASON_LABEL_MAP = new Map<string, string>(REPORT_REASONS.map((r) => [r.value, r.label]));

export function ModerationQueue() {
  const [reports, setReports] = useState<ModerationReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'open' | 'resolved'>('open');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const fetchReports = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const q = query(collection(db, 'reports'), orderBy('createdAt', 'desc'), limit(50));
      const snap = await getDocs(q);
      setReports(snap.docs.map((d) => ({ id: d.id, ...d.data() } as ModerationReport)));
    } catch (error) {
      const info = buildFirestoreErrorInfo(error, OperationType.LIST, 'reports');
      console.error('Moderation queue load error:', JSON.stringify(info));
      setErrorMsg('Could not load moderation reports right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  const handleRemoveListing = async (report: ModerationReport) => {
    const adminUid = auth.currentUser?.uid;
    if (!adminUid) return;
    setBusyId(report.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const prodRef = doc(db, 'products', report.productId);
      const prodSnap = await getDoc(prodRef);
      if (prodSnap.exists()) {
        await deleteDoc(prodRef);
      }
      await updateDoc(doc(db, 'reports', report.id), {
        status: 'resolved_removed',
        resolutionNote: prodSnap.exists()
          ? 'Listing removed by administrator for policy violation.'
          : 'Listing was already removed.',
        reviewedBy: adminUid,
        reviewedAt: serverTimestamp(),
      });
      setReports((prev) =>
        prev.map((r) =>
          r.id === report.id
            ? {
                ...r,
                status: 'resolved_removed',
                resolutionNote: prodSnap.exists()
                  ? 'Listing removed by administrator for policy violation.'
                  : 'Listing was already removed.',
                reviewedBy: adminUid,
              }
            : r
        )
      );
      setSuccessMsg(`Resolved report for "${report.productName}".`);
    } catch (error) {
      const info = buildFirestoreErrorInfo(error, OperationType.UPDATE, `reports/${report.id}`);
      console.error('Remove listing error:', JSON.stringify(info));
      setErrorMsg('Failed to remove listing or update report.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDismiss = async (report: ModerationReport) => {
    const adminUid = auth.currentUser?.uid;
    if (!adminUid) return;
    setBusyId(report.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await updateDoc(doc(db, 'reports', report.id), {
        status: 'dismissed',
        resolutionNote: 'Reviewed by administrator — no violation found.',
        reviewedBy: adminUid,
        reviewedAt: serverTimestamp(),
      });
      setReports((prev) =>
        prev.map((r) =>
          r.id === report.id
            ? {
                ...r,
                status: 'dismissed',
                resolutionNote: 'Reviewed by administrator — no violation found.',
                reviewedBy: adminUid,
              }
            : r
        )
      );
      setSuccessMsg(`Dismissed report for "${report.productName}".`);
    } catch (error) {
      const info = buildFirestoreErrorInfo(error, OperationType.UPDATE, `reports/${report.id}`);
      console.error('Dismiss report error:', JSON.stringify(info));
      setErrorMsg('Failed to dismiss report.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSuspendSeller = async (report: ModerationReport) => {
    const adminUid = auth.currentUser?.uid;
    if (!adminUid) return;
    if (report.sellerId === adminUid) {
      setErrorMsg('You cannot suspend your own administrator account.');
      return;
    }
    setBusyId(report.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const userRef = doc(db, 'users', report.sellerId);
      const userSnap = await getDoc(userRef);
      if (!userSnap.exists()) {
        setErrorMsg('Seller account document was not found.');
        return;
      }
      await updateDoc(userRef, {
        suspended: true,
        suspendedReason: `Suspended after report: ${REASON_LABEL_MAP.get(report.reason) || report.reason}`.slice(0, 300),
        updatedAt: serverTimestamp(),
      });
      setSuccessMsg(`Seller account (${report.sellerId.slice(0, 10)}...) has been suspended.`);
    } catch (error) {
      const info = buildFirestoreErrorInfo(error, OperationType.UPDATE, `users/${report.sellerId}`);
      console.error('Suspend seller error:', JSON.stringify(info));
      setErrorMsg('Failed to suspend seller account.');
    } finally {
      setBusyId(null);
    }
  };

  const openCount = reports.filter((r) => r.status === 'open').length;
  const filtered = reports.filter((r) => {
    if (filter === 'open') return r.status === 'open';
    if (filter === 'resolved') return r.status !== 'open';
    return true;
  });

  return (
    <section className="space-y-4">
      {errorMsg && (
        <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-2xl text-sm flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button onClick={() => setErrorMsg(null)} className="text-red-500 hover:text-red-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-2xl text-sm flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button onClick={() => setSuccessMsg(null)} className="text-emerald-600 hover:text-emerald-800">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 bg-white p-1.5 rounded-2xl border border-gray-100 shadow-sm">
          {(['open', 'resolved', 'all'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={cn(
                'px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors capitalize',
                filter === tab ? 'bg-gray-900 text-white' : 'text-gray-500 hover:bg-gray-50'
              )}
            >
              {tab === 'open' ? `Open (${openCount})` : tab}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={fetchReports}
          disabled={loading}
          className="px-3.5 py-2 bg-white border border-gray-200 text-gray-700 rounded-xl text-xs font-bold hover:bg-gray-50 inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
          Refresh Reports
        </button>
      </div>

      <div className="bg-white rounded-[36px] border border-gray-100 shadow-sm overflow-hidden">
        <div className="p-6 border-b border-gray-100 flex items-center gap-2">
          <Flag className="w-4 h-4 text-red-600" />
          <h2 className="text-base font-black text-gray-900">Marketplace Moderation Queue</h2>
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-gray-400">Loading reports...</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-gray-500">
            {filter === 'open'
              ? 'No open Marketplace reports. All clear.'
              : 'No reports match this filter.'}
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {filtered.map((report) => {
              const isBusy = busyId === report.id;
              const createdLabel = report.createdAt?.toDate
                ? report.createdAt.toDate().toLocaleString()
                : 'Just now';

              return (
                <div key={report.id} className="p-6 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={cn(
                            'px-2.5 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider',
                            report.status === 'open'
                              ? 'bg-red-100 text-red-700'
                              : report.status === 'resolved_removed'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-gray-100 text-gray-600'
                          )}
                        >
                          {report.status === 'resolved_removed' ? 'removed' : report.status}
                        </span>
                        <span className="font-bold text-sm text-gray-900">{report.productName}</span>
                      </div>
                      <p className="text-xs font-semibold text-red-600">
                        Reason: {REASON_LABEL_MAP.get(report.reason) || report.reason}
                      </p>
                      {report.details && <p className="text-xs text-gray-600">{report.details}</p>}
                      {report.resolutionNote && (
                        <p className="text-xs text-emerald-700 font-medium">Resolution: {report.resolutionNote}</p>
                      )}
                      <div className="text-[11px] font-mono text-gray-400 flex flex-wrap gap-x-3 gap-y-0.5 pt-0.5">
                        <span>Listing: {report.productId.slice(0, 12)}...</span>
                        <span>Seller: {report.sellerId.slice(0, 12)}...</span>
                        <span>Reporter: {report.reporterId.slice(0, 12)}...</span>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-gray-400 shrink-0">{createdLabel}</span>
                  </div>

                  {report.status === 'open' && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleRemoveListing(report)}
                        className="px-3.5 py-2 bg-red-600 text-white rounded-xl text-xs font-bold hover:bg-red-700 transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove Listing
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleSuspendSeller(report)}
                        className="px-3.5 py-2 bg-amber-100 text-amber-900 rounded-xl text-xs font-bold hover:bg-amber-200 transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        Suspend Seller
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDismiss(report)}
                        className="px-3.5 py-2 bg-gray-100 text-gray-700 rounded-xl text-xs font-bold hover:bg-gray-200 transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Dismiss
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
