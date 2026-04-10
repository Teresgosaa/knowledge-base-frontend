import api from './client';

export interface FolderCreate {
  name: string;
  description?: string | null;
  parent_id?: number | null;
}

export interface FolderUpdate {
  name?: string;
  description?: string | null;
}

export interface FolderResponse {
  id: number;
  name: string;
  description: string | null;
  s3_key: string;
  parent_id: number | null;
  owner_id: number;
  created_at: string;
  updated_at: string;
}

export interface FolderDetailResponse extends FolderResponse {
  children: FolderResponse[];
}

export async function getFolders(parentId?: number | null): Promise<FolderDetailResponse[]> {
  const params: Record<string, string> = {};
  if (parentId !== null && parentId !== undefined) {
    params.parent_id = String(parentId);
  }
  const res = await api.get<FolderDetailResponse[]>('/folders/', { params });
  return res.data;
}

export async function getFolder(folderId: number): Promise<FolderDetailResponse> {
  const res = await api.get<FolderDetailResponse>(`/folders/${folderId}`);
  return res.data;
}

export async function createFolder(data: FolderCreate): Promise<FolderResponse> {
  const res = await api.post<FolderResponse>('/folders/', data);
  return res.data;
}

export async function updateFolder(folderId: number, data: FolderUpdate): Promise<FolderResponse> {
  const res = await api.patch<FolderResponse>(`/folders/${folderId}`, data);
  return res.data;
}

export async function deleteFolder(folderId: number): Promise<void> {
  await api.delete(`/folders/${folderId}`);
}
