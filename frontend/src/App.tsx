import { supabase } from './lib/supabase';
import type { Session } from '@supabase/supabase-js';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  createAsset,
  deleteAsset,
  getAssetByPassportSlug,
  getReceiptSignedUrl,
  listAssets,
  updateAsset,
  uploadReceipt,
  type AssetResponse,
  type CreateAssetRequest,
} from './api/assets';

const badgeStyles: Record<string, string> = {
  Active: 'bg-emerald-100 text-emerald-800',
  'Expiring Soon': 'bg-amber-100 text-amber-800',
  Expired: 'bg-rose-100 text-rose-800',
};

const emptyForm: CreateAssetRequest = {
  name: '',
  serialNumber: '',
  installDate: new Date().toISOString().slice(0, 10),
  warrantyMonths: 24,
  receiptUrl: '',
  installerName: '',
};

function daysUntil(dateStr: string): number {
  const target = new Date(`${dateStr}T00:00:00`).getTime();
  const now = new Date().setHours(0, 0, 0, 0);
  return Math.ceil((target - now) / (1000 * 60 * 60 * 24));
}

function diffMonths(startStr: string, endStr: string): number {
  const [sy, sm] = startStr.split('-').map(Number);
  const [ey, em] = endStr.split('-').map(Number);
  const months = (ey - sy) * 12 + (em - sm);
  return months > 0 ? months : 24;
}

function getPassportSlugFromPath(): string | null {
  const match = window.location.pathname.match(/^\/passport\/([^/]+)\/?$/);
  return match ? decodeURIComponent(match[1]) : null;
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const passportMatch = window.location.pathname.match(/^\/passport\/([^/?#]+)/);
  const passportSlug = passportMatch ? decodeURIComponent(passportMatch[1]) : null;
  const [authLoading, setAuthLoading] = useState(true);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session ?? null);
      setAuthLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession ?? null);
      setAuthLoading(false);
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  async function handleAuthSubmit(e: FormEvent) {
    e.preventDefault();
    setAuthError(null);
    const action =
      authMode === 'signin'
        ? supabase.auth.signInWithPassword({ email, password })
        : supabase.auth.signUp({ email, password });
    const { error } = await action;
    if (error) setAuthError(error.message);
  }

  const [passportSlugRoute, setPassportSlugRoute] = useState<string | null>(() =>
    getPassportSlugFromPath()
  );
  const [routePassport, setRoutePassport] = useState<AssetResponse | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);

  const [assets, setAssets] = useState<AssetResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [form, setForm] = useState<CreateAssetRequest>(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [editReceiptFile, setEditReceiptFile] = useState<File | null>(null);

  const [editingAsset, setEditingAsset] = useState<AssetResponse | null>(null);
  const [editForm, setEditForm] = useState({
    name: '',
    serialNumber: '',
    warrantyMonths: 24,
    receiptUrl: '',
    installerName: '',
  });
  const [savingEdit, setSavingEdit] = useState(false);

  const [selectedPassport, setSelectedPassport] = useState<AssetResponse | null>(null);
  const [passportLoading, setPassportLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    const onPopState = () => setPassportSlugRoute(getPassportSlugFromPath());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (!passportSlugRoute) return;
    setRouteError(null);
    setRoutePassport(null);
    getAssetByPassportSlug(passportSlugRoute)
      .then(setRoutePassport)
      .catch((err) =>
        setRouteError(err instanceof Error ? err.message : 'Passport not found.')
      );
  }, [passportSlugRoute]);

  async function loadLedger() {
    setLoading(true);
    setError(null);
    try {
      const data = session ? await listAssets() : [];
      setAssets(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load assets.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!passportSlugRoute) loadLedger();
  }, [passportSlugRoute, session]);

  const stats = useMemo(() => {
    const expiringSoon = (Array.isArray(assets) ? assets : []).filter((a) => {
      const d = daysUntil(a.expiryDate);
      return d >= 0 && d <= 60;
    }).length;
    const sharedPassports = (Array.isArray(assets) ? assets : []).filter((a) =>
      Boolean(a.passportSlug)
    ).length;
    return { total: assets.length, expiringSoon, sharedPassports };
  }, [assets]);

  function navigateToPassport(slug: string) {
    window.history.pushState({}, '', `/passport/${encodeURIComponent(slug)}`);
    setPassportSlugRoute(slug);
  }

  function navigateHome() {
    window.history.pushState({}, '', '/');
    setPassportSlugRoute(null);
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    setAssets([]);
  }

  async function handleOpenReceipt(receiptUrlOrPath: string) {
    try {
      const signed = await getReceiptSignedUrl(receiptUrlOrPath);
      window.open(signed, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open receipt.');
    }
  }

  async function handleCreateAsset(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      let created = await createAsset({
        ...form,
        warrantyMonths: Number(form.warrantyMonths) || 0,
      });
      if (receiptFile && session?.user?.id) {
        const storagePath = await uploadReceipt(session.user.id, created.id, receiptFile);
        created = await updateAsset(created.id, { receiptUrl: storagePath });
        setReceiptFile(null);
      }
      setAssets((prev) => [created, ...prev]);
      setForm(emptyForm);
      setIsAddOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create asset.');
    } finally {
      setSubmitting(false);
    }
  }

  function openEditModal(asset: AssetResponse) {
    setEditingAsset(asset);
    setEditReceiptFile(null);
    setEditForm({
      name: asset.name,
      serialNumber: asset.serialNumber ?? '',
      warrantyMonths: diffMonths(asset.installDate, asset.expiryDate),
      receiptUrl: asset.receiptUrl ?? '',
      installerName: '',
    });
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingAsset) return;
    setSavingEdit(true);
    setError(null);
    try {
      let nextReceiptUrl = editForm.receiptUrl;
      if (editReceiptFile && session?.user?.id) {
        nextReceiptUrl = await uploadReceipt(session.user.id, editingAsset.id, editReceiptFile);
        setEditReceiptFile(null);
      }
      const updated = await updateAsset(editingAsset.id, {
        name: editForm.name,
        serialNumber: editForm.serialNumber,
        warrantyMonths: Number(editForm.warrantyMonths) || undefined,
        receiptUrl: nextReceiptUrl,
        installerName: editForm.installerName || undefined,
      });
      setAssets((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setEditingAsset(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update asset.');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleOpenPassport(slug: string) {
    setPassportLoading(true);
    setCopied(false);
    setError(null);
    try {
      const record = await getAssetByPassportSlug(slug);
      setSelectedPassport(record);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load passport.');
    } finally {
      setPassportLoading(false);
    }
  }

  async function handleCopyShareUrl(slug: string) {
    const shareUrl = `${window.location.origin}/passport/${encodeURIComponent(slug)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not copy link to clipboard.');
    }
  }

  async function handleDeleteAsset(id: string) {
    setDeletingId(id);
    setError(null);
    try {
      await deleteAsset(id);
      setAssets((prev) => prev.filter((a) => a.id !== id));
      setConfirmDeleteId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete asset.');
    } finally {
      setDeletingId(null);
    }
  }

  if (passportSlugRoute) {
    return (
      <div className="min-h-screen bg-slate-50 px-6 py-12 text-slate-900">
        <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <div className="mb-6 flex items-center justify-between">
            <h1 className="text-xl font-bold">Warranty Passport</h1>
            <button
              onClick={navigateHome}
              className="text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              &larr; Back to Ledger
            </button>
          </div>
          {routeError ? (
            <p className="text-sm text-rose-700">{routeError}</p>
          ) : !routePassport ? (
            <p className="text-sm text-slate-500">Loading passport...</p>
          ) : (
            <div className="space-y-3 text-sm text-slate-700">
              <p><strong>Name:</strong> {routePassport.name}</p>
              <p><strong>Serial:</strong> {routePassport.serialNumber}</p>
              <p>
                <strong>Installed:</strong> {routePassport.installDate} &middot;{' '}
                <strong>Expires:</strong> {routePassport.expiryDate}
              </p>
              <p><strong>Status:</strong> {routePassport.status}</p>
              <div className="pt-3">
                <button
                  onClick={() => handleCopyShareUrl(routePassport.passportSlug)}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
                >
                  {copied ? 'Copied Share Link!' : 'Copy Share Link'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (!passportSlug && authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-600">
        Loading session...
      </div>
    );
  }

  if (!passportSlug && !session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h1 className="text-xl font-semibold text-slate-900">ProofLedger</h1>
          <p className="mt-1 text-sm text-slate-500">
            {authMode === 'signin'
              ? 'Sign in to manage your assets.'
              : 'Create an account to start tracking warranties.'}
          </p>
          <form onSubmit={handleAuthSubmit} className="mt-5 space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
                placeholder="you@example.com"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
                placeholder="••••••••"
              />
            </div>
            {authError && <p className="text-xs text-red-600">{authError}</p>}
            <button
              type="submit"
              className="w-full rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              {authMode === 'signin' ? 'Sign In' : 'Sign Up'}
            </button>
          </form>
          <button
            type="button"
            onClick={() => {
              setAuthError(null);
              setAuthMode(authMode === 'signin' ? 'signup' : 'signin');
            }}
            className="mt-4 w-full text-center text-xs text-slate-600 hover:text-slate-900"
          >
            {authMode === 'signin'
              ? "Don't have an account? Sign up"
              : 'Already have an account? Sign in'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4">
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">ProofLedger</h1>
        <div className="flex items-center gap-3">
          {session?.user?.email && (
            <span className="hidden text-xs text-slate-500 sm:inline">{session.user.email}</span>
          )}
          <button
            type="button"
            onClick={() => {
              setReceiptFile(null);
              setIsAddOpen(true);
            }}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            + Add Asset
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Sign Out
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-8">
        {error && (
          <div className="mb-6 flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            <span>{error}</span>
            <button onClick={() => setError(null)} className="font-medium underline">
              Dismiss
            </button>
          </div>
        )}

        <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-sm text-slate-500">Total Assets</p>
            <p className="mt-1 text-2xl font-semibold">{stats.total}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-sm text-slate-500">Expiring (&lt;60 days)</p>
            <p className="mt-1 text-2xl font-semibold text-amber-600">{stats.expiringSoon}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-sm text-slate-500">Shared Passports</p>
            <p className="mt-1 text-2xl font-semibold text-emerald-600">
              {stats.sharedPassports}
            </p>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
            <h2 className="text-base font-semibold">Warranty Ledger</h2>
            <button
              onClick={loadLedger}
              className="text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              Refresh
            </button>
          </div>

          {loading ? (
            <div className="px-6 py-8 text-sm text-slate-500">Loading assets from Supabase...</div>
          ) : assets.length === 0 ? (
            <div className="px-6 py-8 text-sm text-slate-500">
              No assets yet. Click <strong>+ Add Asset</strong> to persist your first record.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {(Array.isArray(assets) ? assets : []).map((asset) => {
                const daysLeft = daysUntil(asset.expiryDate);
                const isExpiringSoon = daysLeft >= 0 && daysLeft <= 60;
                return (
                  <div
                    key={asset.id}
                    className={`flex flex-col justify-between gap-2 px-6 py-4 sm:flex-row sm:items-center ${
                      isExpiringSoon ? 'bg-amber-50/60' : ''
                    }`}
                  >
                    <div>
                      <p className="font-medium text-slate-900">{asset.name}</p>
                      <p className="text-sm text-slate-500">
                        Serial: {asset.serialNumber} &middot; Expires {asset.expiryDate}
                        {isExpiringSoon ? ` (${daysLeft}d left)` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-medium ${
                          badgeStyles[asset.status] ?? 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {asset.status}
                      </span>
                      <button
                        disabled={passportLoading || !asset.passportSlug}
                        onClick={() => handleOpenPassport(asset.passportSlug)}
                        className="text-sm font-medium text-slate-600 hover:text-slate-900 disabled:opacity-40"
                      >
                        Passport Link &rarr;
                      </button>
                      {asset.receiptUrl && (
                        <button
                          type="button"
                          onClick={() => handleOpenReceipt(asset.receiptUrl)}
                          className="text-xs font-medium text-sky-700 hover:text-sky-900"
                        >
                          Receipt
                        </button>
                      )}
                      <button
                        onClick={() => openEditModal(asset)}
                        className="text-sm font-medium text-slate-600 hover:text-slate-900"
                      >
                        Edit
                      </button>
                      {confirmDeleteId === asset.id ? (
                        <span className="flex items-center gap-2 text-sm">
                          <button
                            disabled={deletingId === asset.id}
                            onClick={() => handleDeleteAsset(asset.id)}
                            className="font-semibold text-rose-700 underline disabled:opacity-40"
                          >
                            {deletingId === asset.id ? 'Deleting...' : 'Confirm'}
                          </button>
                          <button
                            onClick={() => setConfirmDeleteId(null)}
                            className="text-slate-500 hover:text-slate-800"
                          >
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button
                          onClick={() => setConfirmDeleteId(asset.id)}
                          className="text-sm font-medium text-rose-600 hover:text-rose-800"
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {isAddOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form
            onSubmit={handleCreateAsset}
            className="w-full max-w-md space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-lg"
          >
            <h3 className="text-base font-semibold">Add Warranty Asset</h3>
            <label className="block text-sm">
              <span className="text-slate-600">Asset Name</span>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </label>
            <label className="block text-sm">
              <span className="text-slate-600">Serial Number</span>
              <input
                required
                value={form.serialNumber}
                onChange={(e) => setForm({ ...form, serialNumber: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm">
                <span className="text-slate-600">Install Date</span>
                <input
                  type="date"
                  required
                  value={form.installDate}
                  onChange={(e) => setForm({ ...form, installDate: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block text-sm">
                <span className="text-slate-600">Warranty (months)</span>
                <input
                  type="number"
                  min={0}
                  required
                  value={form.warrantyMonths}
                  onChange={(e) => setForm({ ...form, warrantyMonths: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
            </div>
            <label className="block text-sm">
              <span className="text-slate-600">Installer Name</span>
              <input
                value={form.installerName}
                onChange={(e) => setForm({ ...form, installerName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </label>
            <label className="block text-sm">
              <span className="text-slate-600">Receipt / Warranty File (PDF or image)</span>
              <input
                type="file"
                accept=".pdf,image/*"
                onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </label>
            <label className="block text-sm">
              <span className="text-slate-600">Receipt Path / URL (optional)</span>
              <input
                value={form.receiptUrl}
                onChange={(e) => setForm({ ...form, receiptUrl: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsAddOpen(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                {submitting ? 'Saving...' : 'Save Asset'}
              </button>
            </div>
          </form>
        </div>
      )}

      {editingAsset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-md space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-lg"
          >
            <h3 className="text-base font-semibold">Edit Asset</h3>
            <label className="block text-sm">
              <span className="text-slate-600">Asset Name</span>
              <input
                required
                value={editForm.name}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </label>
            <label className="block text-sm">
              <span className="text-slate-600">Serial Number</span>
              <input
                value={editForm.serialNumber}
                onChange={(e) => setEditForm({ ...editForm, serialNumber: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </label>
            <label className="block text-sm">
              <span className="text-slate-600">Warranty (months)</span>
              <input
                type="number"
                min={1}
                required
                value={editForm.warrantyMonths}
                onChange={(e) => setEditForm({ ...editForm, warrantyMonths: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </label>
            <label className="block text-sm">
              <span className="text-slate-600">Installer Name</span>
              <input
                value={editForm.installerName}
                onChange={(e) => setEditForm({ ...editForm, installerName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </label>
            <label className="block text-sm">
              <span className="text-slate-600">Replace Receipt (PDF or image)</span>
              <input
                type="file"
                accept=".pdf,image/*"
                onChange={(e) => setEditReceiptFile(e.target.files?.[0] ?? null)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </label>
            <label className="block text-sm">
              <span className="text-slate-600">Receipt Path / URL</span>
              <input
                value={editForm.receiptUrl}
                onChange={(e) => setEditForm({ ...editForm, receiptUrl: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingAsset(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                {savingEdit ? 'Updating...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {selectedPassport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md space-y-3 rounded-xl border border-slate-200 bg-white p-6 shadow-lg">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Asset Passport</h3>
              <button
                onClick={() => setSelectedPassport(null)}
                className="text-sm text-slate-500 hover:text-slate-900"
              >
                Close
              </button>
            </div>
            <p className="text-sm text-slate-600"><strong>Name:</strong> {selectedPassport.name}</p>
            <p className="text-sm text-slate-600"><strong>Serial:</strong> {selectedPassport.serialNumber}</p>
            <p className="text-sm text-slate-600">
              <strong>Installed:</strong> {selectedPassport.installDate} &middot;{' '}
              <strong>Expires:</strong> {selectedPassport.expiryDate}
            </p>
            <p className="text-sm text-slate-600"><strong>Status:</strong> {selectedPassport.status}</p>
            <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-100 p-2.5">
              <p className="break-all font-mono text-xs text-slate-700">
                /passport/{selectedPassport.passportSlug}
              </p>
              <div className="flex shrink-0 gap-2">
                <button
                  onClick={() => navigateToPassport(selectedPassport.passportSlug)}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
                >
                  Open Page
                </button>
                <button
                  onClick={() => handleCopyShareUrl(selectedPassport.passportSlug)}
                  className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                >
                  {copied ? 'Copied!' : 'Copy Link'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
