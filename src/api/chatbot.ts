import api from './client';

export interface ChatRequest {
  question: string;
  conversation_id?: string;
}

export interface ChatResponse {
  conversation_id: string;
  question: string;
  answer: string;
  cypher: string | null;
  result_count: number;
  success: boolean;
}

export async function sendChatQuery(data: ChatRequest): Promise<ChatResponse> {
  const res = await api.post<ChatResponse>('/chatbot/query', data);
  return res.data;
}
