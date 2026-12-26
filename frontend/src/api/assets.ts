import { getAccessToken, supabase } from '../lib/supabase';

export interface CreateAssetRequest {
  name: string;
  serialNumber: string;
  installDate: string; // YYYY-MM-DD
  warrantyMonths: number;
  receiptUrl: string;
  installerName: string;
}

export interface UpdateAssetRequest {
  name?: string;
  serialNumber?: string;
  warrantyMonths?: number;
  receiptUrl?: string;
  installerName?: string;
}

export interface AssetResponse {
  id: string;
  name: string;
  serialNumber: string;
  installDate: string;
  expiryDate: string;
  status: string;
  receiptUrl: string;
  passportSlug: string;
}

export const API_BASE =
  import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5222';

async function authHeaders(): Promise<HeadersInit> {
  const token = await getAccessToken();
  if (!token) throw new Error('Not signed in.');
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function listAssets(): Promise<AssetResponse[]> {
  const res = await fetch(`${API_BASE}/api/Assets`, {
    headers: await authHeaders(),
  });
  if (!res.ok) throw new Error(`GET /api/Assets failed (${res.status})`);
  return res.json();
}

export async function createAsset(
  payload: CreateAssetRequest
): Promise<AssetResponse> {
  const res = await fetch(`${API_BASE}/api/Assets`, {
    method: 'POST',
    headers: await authHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`POST /api/Assets failed (${res.status})`);
  return res.json();
}

export async function updateAsset(
  id: string,
  payload: UpdateAssetRequest
): Promise<AssetResponse> {
  const res = await fetch(`${API_BASE}/api/Assets/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: await authHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`PATCH /api/Assets/${id} failed (${res.status})`);
  return res.json();
}

export async function getAssetByPassportSlug(
  slug: string
): Promise<AssetResponse> {
  const res = await fetch(
    `${API_BASE}/api/Assets/passport/${encodeURIComponent(slug)}`
  );
  if (!res.ok) throw new Error(`GET passport failed (${res.status})`);
  return res.json();
}

export async function deleteAsset(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/api/Assets/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: await authHeaders(),
  });
  if (!res.ok) throw new Error(`DELETE /api/Assets/${id} failed (${res.status})`);
}

export async function uploadReceipt(
  userId: string,
  assetId: string,
  file: File
): Promise<string> {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = `${userId}/${assetId}/${Date.now()}-${safeName}`;
  const { error } = await supabase.storage
    .from('warranty-docs')
    .upload(path, file, {
      upsert: false,
      contentType: file.type || undefined,
    });
  if (error) {
    throw new Error(`Receipt upload failed: ${error.message}`);
  }
  return path;
}

export async function getReceiptSignedUrl(
  receiptUrlOrPath: string,
  expiresInSeconds = 300
): Promise<string> {
  if (/^https?:\/\//i.test(receiptUrlOrPath)) return receiptUrlOrPath;
  const { data, error } = await supabase.storage
    .from('warranty-docs')
    .createSignedUrl(receiptUrlOrPath, expiresInSeconds);
  if (error || !data?.signedUrl) {
    throw new Error(
      `Could not create receipt link: ${error?.message ?? 'unknown error'}`
    );
  }
  return data.signedUrl;
}
