import { createContext, useContext, useState, useCallback, type ReactNode } from 'react';
import * as chatApi from '../api/chatbot';
import { validateContract } from '../api/validator';
import type { ValidationReport } from '../api/validator';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  cypher?: string | null;
  resultCount?: number;
  retrievalMode?: chatApi.RetrievalMode;
  tokens?: chatApi.TokenUsage | null;
  sources?: chatApi.HybridSources | null;
  timestamp: Date;
}

interface ChatContextValue {
  messages: ChatMessage[];
  retrievalMode: chatApi.RetrievalMode;
  loading: boolean;
  selectedDocumentId: string | null;
  selectedDocumentName: string | null;
  selectedFolderId: number | null;
  setSelectedDocument: (id: string | null, name: string | null) => void;
  setSelectedFolderId: (id: number | null) => void;
  setRetrievalMode: (mode: chatApi.RetrievalMode) => void;
  sendMessage: (question: string) => Promise<void>;
  clearChat: () => void;
}

const ChatContext = createContext<ChatContextValue | null>(null);

const VALIDATION_KEYWORDS = ['проверь', 'проверка', 'проверить', 'проанализируй', 'проанализировать', 'анализ договора'];

function isValidationRequest(text: string): boolean {
  const lower = text.toLowerCase();
  return VALIDATION_KEYWORDS.some((kw) => lower.includes(kw));
}

function formatValidationReport(report: ValidationReport): string {
  const statusEmoji: Record<string, string> = { OK: '✅', WARNING: '⚠️', REJECT: '❌' };
  const overall = statusEmoji[report.overall_status] || '❓';

  const okCount = report.results?.filter((r) => r.status === 'OK').length ?? 0;
  const warnCount = report.results?.filter((r) => r.status === 'WARNING').length ?? 0;
  const rejectCount = report.results?.filter((r) => r.status === 'REJECT').length ?? 0;

  let md = `## ${overall} Проверка договора: **${report.overall_status}**\n\n`;
  md += `✅ ${okCount} · ⚠️ ${warnCount} · ❌ ${rejectCount}\n\n`;
  md += `---\n\n`;

  for (const r of report.results ?? []) {
    const emoji = statusEmoji[r.status] || '❓';
    md += `### ${emoji} ${r.criterion_name}\n`;
    md += `${r.summary}\n`;
    if (r.recommendations.length > 0) {
      md += `\n**Рекомендации:**\n`;
      for (const rec of r.recommendations) {
        md += `- ${rec}\n`;
      }
    }
    md += `\n`;
  }

  return md;
}

export function ChatProvider({ children }: { children: ReactNode }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [retrievalMode, setRetrievalMode] = useState<chatApi.RetrievalMode>('hybrid');
  const [loading, setLoading] = useState(false);
  const [selectedDocumentId, setSelectedDocumentId] = useState<string | null>(null);
  const [selectedDocumentName, setSelectedDocumentName] = useState<string | null>(null);
  const [selectedFolderId, setSelectedFolderId] = useState<number | null>(null);

  const setSelectedDocument = useCallback((id: string | null, name: string | null) => {
    setSelectedDocumentId(id);
    setSelectedDocumentName(name);
  }, []);

  const sendMessage = useCallback(async (question: string) => {
    if (!question.trim() || loading) return;

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: question,
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);

    try {
      if (isValidationRequest(question) && selectedDocumentId) {
        const report = await validateContract({ document_id: selectedDocumentId, contract_type: 'transport' });
        const assistantMsg: ChatMessage = {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: formatValidationReport(report),
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, assistantMsg]);
      } else if (isValidationRequest(question) && !selectedDocumentId) {
        const assistantMsg: ChatMessage = {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: 'Выберите документ для проверки в выпадающем списке над полем ввода.',
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, assistantMsg]);
      } else {
        const history = messages.slice(-6).map((m) => ({
          role: m.role,
          content: m.content,
        }));
        const response = await chatApi.sendChatQuery({
          question,
          retrieval_mode: retrievalMode,
          history,
          filter_folder_id: selectedFolderId,
        });
        const assistantMsg: ChatMessage = {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: response.answer,
          cypher: response.cypher,
          resultCount: response.result_count,
          retrievalMode: response.retrieval_mode,
          tokens: response.tokens,
          sources: response.sources,
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, assistantMsg]);
      }
    } catch {
      const errorMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: 'Произошла ошибка при обработке запроса. Пожалуйста, попробуйте ещё раз.',
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setLoading(false);
    }
  }, [loading, retrievalMode, selectedDocumentId, selectedFolderId]);

  const clearChat = useCallback(() => {
    setMessages([]);
  }, []);

  return (
    <ChatContext.Provider value={{
      messages, retrievalMode, loading,
      selectedDocumentId, selectedDocumentName, selectedFolderId,
      setSelectedDocument, setSelectedFolderId, setRetrievalMode, sendMessage, clearChat,
    }}>
      {children}
    </ChatContext.Provider>
  );
}

export function useChat() {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error('useChat must be used within ChatProvider');
  return ctx;
}
