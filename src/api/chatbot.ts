import api from './client';

export type RetrievalMode = 'graph_qa' | 'rag_anything' | 'hybrid';

export interface HistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatRequest {
  question: string;
  conversation_id?: string;
  retrieval_mode?: RetrievalMode;
  history?: HistoryMessage[];
  filter_folder_id?: number | null;
}

export interface TokenUsage {
  prompt: number;
  completion: number;
  total: number;
}

export interface HybridSources {
  graph_used: boolean;
  vector_used: boolean;
  graph_result_count: number;
  vector_context?: string | null;
}

export interface ChatResponse {
  conversation_id: string;
  question: string;
  answer: string;
  cypher: string | null;
  result_count: number;
  success: boolean;
  retrieval_mode: RetrievalMode;
  tokens?: TokenUsage | null;
  sources?: HybridSources | null;
}

export async function sendChatQuery(data: ChatRequest): Promise<ChatResponse> {
  const res = await api.post<ChatResponse>('/chatbot/query', data);
  return res.data;
}
