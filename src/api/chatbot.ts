import api from './client';

export type RetrievalMode = 'graph_qa' | 'rag_anything';

export interface ChatRequest {
  question: string;
  conversation_id?: string;
  retrieval_mode?: RetrievalMode;
}

export interface ChatResponse {
  conversation_id: string;
  question: string;
  answer: string;
  cypher: string | null;
  result_count: number;
  success: boolean;
  retrieval_mode: RetrievalMode;
}

export async function sendChatQuery(data: ChatRequest): Promise<ChatResponse> {
  const res = await api.post<ChatResponse>('/chatbot/query', data);
  return res.data;
}
