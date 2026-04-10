import api from './client';

export interface FileResponse {
  id: number;
  name: string;
  original_name: string;
  s3_key: string;
  content_type: string | null;
  size: number | null;
  description: string | null;
  folder_id: number;
  owner_id: number;
  created_at: string;
  updated_at: string;
}

export interface FileUpdate {
  name?: string;
  description?: string | null;
}

export interface FileDownloadResponse {
  download_url: string;
}

export async function getFiles(folderId: number): Promise<FileResponse[]> {
  const res = await api.get<FileResponse[]>(`/files/${folderId}`);
  return res.data;
}

export async function uploadFile(folderId: number, file: File): Promise<FileResponse> {
  const formData = new FormData();
  formData.append('file', file);
  const res = await api.post<FileResponse>(`/files/${folderId}`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data;
}

export async function updateFile(fileId: number, data: FileUpdate): Promise<FileResponse> {
  const res = await api.patch<FileResponse>(`/files/${fileId}`, data);
  return res.data;
}

export async function deleteFile(fileId: number): Promise<void> {
  await api.delete(`/files/${fileId}`);
}

export async function downloadFile(fileId: number): Promise<string> {
  const res = await api.get<FileDownloadResponse>(`/files/download/${fileId}`);
  return res.data.download_url;
}
