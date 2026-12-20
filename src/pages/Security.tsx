import { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, ShieldAlert, RefreshCw, Lock, Cloud, Activity, Flag, Download } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { auth } from '../lib/firebase';
import { cn } from '../lib/utils';
import { ModerationQueue } from '../components/ModerationQueue';

const ADMIN_EMAIL = 'oomcmoo@gmail.com';

interface SecurityEventItem {
  id: string;
  ts: string;
  type: string;
  severity: 'info' | 'warning' | 'high' | 'critical';
  path: string;
  method: string;
  ip: string;
  cfRay: string | null;
  cfCountry: string | null;
  uid: string | null;
  detail: string;
}

interface SecurityApiResponse {
  cloudflare: {
    accessJwtEnforced: boolean;
    receivingCfHeaders: boolean;
  };
  totals: {
    total: number;
    info: number;
    warning: number;
    high: number;
    critical: number;
  };
  events: SecurityEventItem[];
}

export default function Security() {
  const { user, loading: authLoading } = useAuth();
  const [data, setData] = useState<SecurityApiResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [activeTab, setActiveTab] = useState<'events' | 'moderation'>('events');

  const isAdmin =
    Boolean(user) &&
    user?.emailVerified === true &&
    user?.email?.toLowerCase() === ADMIN_EMAIL;

  const fetchEvents = useCallback(async () => {
    if (!auth.currentUser || !isAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const token = await auth.currentUser.getIdToken();
      const resp = await fetch('/api/security/events', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) {
        const body = await resp.json().catch(() => ({ error: 'Access denied.' }));
        throw new Error(body.error || 'Could not load security audit log.');
      }
      const json = (await resp.json()) as SecurityApiResponse;
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load security audit events.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  const handleDownloadProject = async () => {
    if (!auth.currentUser || !isAdmin || downloading) return;
    setDownloading(true);
    setError(null);
    try {
      const token = await auth.currentUser.getIdToken();
      const resp = await fetch('/api/security/export-project', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) {
        const body = await resp.json().catch(() => ({ error: 'Download failed.' }));
        throw new Error(body.error || 'Could not download project archive.');
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'oomcmoo-digital-project.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to download project archive.');
    } finally {
      setDownloading(false);
    }
  };

  useEffect(() => {
    if (!authLoading && isAdmin) {
      fetchEvents();
    }
  }, [authLoading, isAdmin, fetchEvents]);

  if (authLoading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-indigo-100 border-t-indigo-600 rounded-full animate-spin" />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-[36px] p-10 border border-gray-100 shadow-lg text-center space-y-4">
          <Lock className="w-10 h-10 text-gray-300 mx-auto" />
          <h1 className="text-2xl font-black text-gray-900">Restricted Area</h1>
          <p className="text-sm text-gray-500">
            Security audit logs are restricted to the verified platform administrator.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-8 pb-24">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="baseball-title text-4xl md:text-5xl flex items-center gap-3">
            <ShieldCheck className="w-8 h-8 text-emerald-500 shrink-0" />
            Security & Moderation
          </h1>
          <p className="text-sm text-gray-500">
            Server-side threat audit logs, Cloudflare Zero Trust status, and Marketplace report triage.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDownloadProject}
            disabled={downloading}
            className="px-4 py-2.5 bg-sky-600 text-white rounded-2xl text-xs font-bold hover:bg-sky-700 transition-colors inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            <Download className={cn('w-4 h-4', downloading && 'animate-bounce')} />
            {downloading ? 'Preparing ZIP...' : 'Download Project (.zip)'}
          </button>
          {activeTab === 'events' && (
            <button
              onClick={fetchEvents}
              disabled={loading}
              className="px-4 py-2.5 bg-gray-900 text-white rounded-2xl text-xs font-bold hover:bg-black transition-colors inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={cn('w-4 h-4', loading && 'animate-spin')} />
              Refresh Log
            </button>
          )}
        </div>
      </header>

      <div className="flex gap-2 bg-white p-1.5 rounded-2xl border border-gray-100 shadow-sm w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('events')}
          className={cn(
            'px-4 py-2 rounded-xl text-xs font-bold transition-colors inline-flex items-center gap-2',
            activeTab === 'events' ? 'bg-gray-900 text-white' : 'text-gray-500 hover:bg-gray-50'
          )}
        >
          <Activity className="w-3.5 h-3.5" />
          Threat Monitor
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('moderation')}
          className={cn(
            'px-4 py-2 rounded-xl text-xs font-bold transition-colors inline-flex items-center gap-2',
            activeTab === 'moderation' ? 'bg-gray-900 text-white' : 'text-gray-500 hover:bg-gray-50'
          )}
        >
          <Flag className="w-3.5 h-3.5" />
          Moderation Queue
        </button>
      </div>

      {activeTab === 'moderation' ? (
        <ModerationQueue />
      ) : (
        <>
          {error && (
            <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-2xl text-sm flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {data && (
            <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white p-6 rounded-[32px] border border-gray-100 shadow-sm space-y-2">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-gray-400">
                <Cloud className="w-4 h-4 text-orange-500" />
                Cloudflare Zero Trust Edge
              </div>
              <p className="text-base font-bold text-gray-900">
                {data.cloudflare.accessJwtEnforced
                  ? 'Access JWT Verification Active'
                  : 'Ready (Set CF_ACCESS_TEAM_DOMAIN & CF_ACCESS_AUD)'}
              </p>
              <p className="text-xs text-gray-500">
                {data.cloudflare.receivingCfHeaders
                  ? 'Receiving Cloudflare edge trace headers (CF-Ray / CF-Connecting-IP).'
                  : 'Not currently proxied behind Cloudflare on this preview URL. Deploy cloudflare/worker.ts on your custom domain to activate edge WAF & Logpush.'}
              </p>
            </div>

            <div className="bg-white p-6 rounded-[32px] border border-gray-100 shadow-sm grid grid-cols-4 gap-3 items-center text-center">
              <CountBox label="Total" value={data.totals.total} className="text-gray-900" />
              <CountBox label="Warn" value={data.totals.warning} className="text-amber-600" />
              <CountBox label="High" value={data.totals.high} className="text-orange-600" />
              <CountBox label="Crit" value={data.totals.critical} className="text-red-600" />
            </div>
          </div>

          <section className="bg-white rounded-[36px] border border-gray-100 shadow-sm overflow-hidden">
            <div className="p-6 border-b border-gray-100 flex items-center gap-2">
              <Activity className="w-4 h-4 text-indigo-600" />
              <h2 className="text-base font-black text-gray-900">Recent Recorded Events</h2>
            </div>

            {data.events.length === 0 ? (
              <div className="p-10 text-center text-sm text-gray-500">
                No security blocks or policy events recorded in the current server process yet.
              </div>
            ) : (
              <div className="divide-y divide-gray-100">
                {data.events.map((ev) => (
                  <div key={ev.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider',
                            ev.severity === 'critical'
                              ? 'bg-red-100 text-red-700'
                              : ev.severity === 'high'
                                ? 'bg-orange-100 text-orange-700'
                                : ev.severity === 'warning'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-gray-100 text-gray-600'
                          )}
                        >
                          {ev.severity}
                        </span>
                        <span className="font-bold text-gray-900">{ev.type}</span>
                        <span className="font-mono text-gray-400">
                          {ev.method} {ev.path}
                        </span>
                      </div>
                      <p className="text-gray-600">{ev.detail}</p>
                      <div className="text-[11px] text-gray-400 flex flex-wrap gap-x-3 gap-y-0.5 font-mono">
                        <span>IP: {ev.ip}</span>
                        {ev.cfCountry && <span>Country: {ev.cfCountry}</span>}
                        {ev.cfRay && <span>CF-Ray: {ev.cfRay}</span>}
                        {ev.uid && <span>UID: {ev.uid.slice(0, 12)}...</span>}
                      </div>
                    </div>
                    <span className="text-[11px] text-gray-400 shrink-0 font-mono">
                      {new Date(ev.ts).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
            </>
          )}
        </>
      )}
    </div>
  );
}

function CountBox({ label, value, className }: { label: string; value: number; className: string }) {
  return (
    <div>
      <div className={cn('text-2xl font-black', className)}>{value}</div>
      <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">{label}</div>
    </div>
  );
}
