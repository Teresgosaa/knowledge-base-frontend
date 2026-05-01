import api from './client';

export interface ProcessRequest {
  folder_id: number;
  use_vision?: boolean;
}

export interface ProcessResponse {
  task_id: string;
}

export interface TaskStatusResponse {
  task_id: string;
  folder_id: number;
  status: string;
  total_files: number | null;
  error: string | null;
  result: Record<string, unknown> | null;
}

export async function processFolder(data: ProcessRequest): Promise<ProcessResponse> {
  const res = await api.post<ProcessResponse>('/rag-anything/process', data);
  return res.data;
}

export async function getTaskStatus(taskId: string): Promise<TaskStatusResponse> {
  const res = await api.get<TaskStatusResponse>(`/rag-anything/status/${taskId}`);
  return res.data;
}
