import { useState, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useChat } from '../context/ChatContext';
import { LogOut, MessageSquare, Folder, Network, Send, Bot, User, Database, ChevronDown, ChevronUp, Trash2, Sun, Moon, BookOpen, Layers, FileText, ShieldCheck } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { getFolders } from '../api/folders';
import { getFiles } from '../api/files';
import type { FolderResponse } from '../api/folders';
import type { FileResponse } from '../api/files';

export default function ChatPage() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { messages, retrievalMode, loading, selectedDocumentId, selectedDocumentName, setSelectedDocument, setSelectedFolderId: setFilterFolderId, setRetrievalMode, sendMessage, clearChat } = useChat();
  const [input, setInput] = useState('');
  const [expandedCypher, setExpandedCypher] = useState<Set<string>>(new Set());
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const [folders, setFolders] = useState<FolderResponse[]>([]);
  const [files, setFiles] = useState<FileResponse[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<number | null>(null);

  useEffect(() => {
    getFolders(null).then(setFolders).catch(() => {});
  }, []);

  const handleFolderChange = async (folderId: number | null) => {
    setSelectedFolderId(folderId);
    setFilterFolderId(folderId);
    setFiles([]);
    setSelectedDocument(null, null);
    if (folderId) {
      const f = await getFiles(folderId).catch(() => [] as FileResponse[]);
      setFiles(f);
    }
  };

  const handleFileChange = (fileId: number | null) => {
    if (!fileId) { setSelectedDocument(null, null); return; }
    const file = files.find((f) => f.id === fileId);
    if (file) setSelectedDocument(file.s3_key, file.original_name);
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async () => {
    const question = input.trim();
    if (!question || loading) return;
    setInput('');
    await sendMessage(question);
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const toggleCypher = (msgId: string) => {
    setExpandedCypher((prev) => {
      const next = new Set(prev);
      if (next.has(msgId)) {
        next.delete(msgId);
      } else {
        next.add(msgId);
      }
      return next;
    });
  };

  const handleClearChat = () => {
    clearChat();
    setExpandedCypher(new Set());
  };

  const formatTime = (date: Date) => {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div style={styles.layout}>
      <header style={styles.header}>
        <div style={styles.headerLeft}>
          <div style={styles.headerLogo}>
            <MessageSquare size={22} />
          </div>
          <h1 style={styles.headerTitle}>Графовый чат-бот</h1>
          <div style={styles.modeToggle}>
            <button
              style={{
                ...styles.modeBtn,
                ...(retrievalMode === 'graph_qa' ? styles.modeBtnActive : {}),
              }}
              onClick={() => setRetrievalMode('graph_qa')}
              title="Cypher-запросы к Neo4j"
            >
              <Database size={14} /> Graph QA
            </button>
            <button
              style={{
                ...styles.modeBtn,
                ...(retrievalMode === 'rag_anything' ? styles.modeBtnActive : {}),
              }}
              onClick={() => setRetrievalMode('rag_anything')}
              title="RAG Anything — retrieval из LightRAG"
            >
              <BookOpen size={14} /> RAG Anything
            </button>
            <button
              style={{
                ...styles.modeBtn,
                ...(retrievalMode === 'hybrid' ? styles.modeBtnActive : {}),
              }}
              onClick={() => setRetrievalMode('hybrid')}
              title="Hybrid — граф + векторный поиск"
            >
              <Layers size={14} /> Hybrid
            </button>
          </div>
        </div>
        <div style={styles.headerRight}>
          <Link to="/" style={styles.navLink}>
            <Folder size={16} /> Папки
          </Link>
          <Link to="/graph" style={styles.navLink}>
            <Network size={16} /> Граф
          </Link>
          <span style={styles.userName}>{user?.full_name || user?.username}</span>
          <button onClick={toggleTheme} style={styles.themeBtn} title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}>
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button onClick={logout} className="logout-btn" style={styles.logoutBtn} title="Выйти">
            <LogOut size={18} />
          </button>
        </div>
      </header>

      {/* Document selector */}
      <div style={styles.docSelector}>
        <FileText size={14} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
        <select
          style={styles.docSelect}
          value={selectedFolderId ?? ''}
          onChange={(e) => handleFolderChange(e.target.value ? Number(e.target.value) : null)}
        >
          <option value="">Выберите папку...</option>
          {folders.map((f) => (
            <option key={f.id} value={f.id}>{f.name}</option>
          ))}
        </select>
        <select
          style={styles.docSelect}
          value={files.find((f) => f.s3_key === selectedDocumentId)?.id ?? ''}
          onChange={(e) => handleFileChange(e.target.value ? Number(e.target.value) : null)}
          disabled={files.length === 0}
        >
          <option value="">Выберите файл...</option>
          {files.map((f) => (
            <option key={f.id} value={f.id}>{f.original_name}</option>
          ))}
        </select>
        {selectedDocumentName && (
          <span style={{ fontSize: 12, color: 'var(--accent-secondary)', display: 'flex', alignItems: 'center', gap: 4 }}>
            <ShieldCheck size={12} /> {selectedDocumentName}
          </span>
        )}
      </div>

      <main style={styles.main}>
        <div style={styles.chatContainer}>
          {messages.length === 0 && (
            <div style={styles.emptyState}>
              <div style={styles.emptyIcon}>
                <Bot size={48} />
              </div>
              <h2 style={styles.emptyTitle}>
                {retrievalMode === 'graph_qa'
                  ? 'Задайте вопрос о вашем графе знаний'
                  : retrievalMode === 'rag_anything'
                  ? 'Задайте вопрос по документам'
                  : 'Гибридный поиск по графу и документам'}
              </h2>
              <p style={styles.emptyDesc}>
                {retrievalMode === 'graph_qa'
                  ? 'Отправляйте запросы к базе данных Neo4j на естественном языке. Я переведу ваши вопросы в Cypher-запросы и верну ответы.'
                  : retrievalMode === 'rag_anything'
                  ? 'Используйте RAG Anything для поиска ответов в обработанных документах с помощью LightRAG.'
                  : 'Поиск одновременно по графу знаний (Neo4j) и векторной базе (Qdrant). Даёт наиболее полный ответ.'}
              </p>
              <div style={styles.suggestions}>
                {(retrievalMode === 'graph_qa'
                  ? [
                      'Какие типы сущностей есть в графе?',
                      'Покажите все узлы, связанные с договорами',
                      'Сколько документов хранится?',
                    ]
                  : retrievalMode === 'rag_anything'
                  ? [
                      'Какие материалы поставляются по договорам?',
                      'Перечислите основных поставщиков',
                      'Какие условия оплаты указаны в документах?',
                    ]
                  : [
                      'Какой тариф по маршруту Москва — Екатеринбург?',
                      'Кто является сторонами договора?',
                      'Какие условия расторжения договора?',
                    ]
                ).map((suggestion) => (
                  <button
                    key={suggestion}
                    style={styles.suggestionBtn}
                    onClick={() => { setInput(suggestion); inputRef.current?.focus(); }}
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div style={styles.messagesArea}>
            {messages.map((msg) => (
              <div
                key={msg.id}
                style={{
                  ...styles.messageRow,
                  justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start',
                }}
              >
                {msg.role === 'assistant' && (
                  <div style={styles.avatarAssistant}>
                    <Bot size={18} />
                  </div>
                )}
                <div
                  style={{
                    ...styles.messageBubble,
                    ...(msg.role === 'user' ? styles.userBubble : styles.assistantBubble),
                  }}
                >
                  <div className="markdown-body" style={styles.messageContent}>
                    {msg.role === 'assistant' ? (
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {msg.content}
                      </ReactMarkdown>
                    ) : (
                      msg.content
                    )}
                  </div>

                  {msg.role === 'assistant' && msg.sources && (
                    <div style={styles.cypherSection}>
                      <button
                        style={styles.cypherToggle}
                        onClick={() => toggleCypher(msg.id + '_sources')}
                      >
                        <Layers size={12} />
                        <span>Источники</span>
                        <span style={{...styles.resultBadge, background: msg.sources.graph_used ? 'var(--accent-primary)' : 'var(--bg-tertiary)', color: '#fff', opacity: msg.sources.graph_used ? 1 : 0.4}}>Граф</span>
                        <span style={{...styles.resultBadge, background: msg.sources.vector_used ? 'var(--accent-secondary)' : 'var(--bg-tertiary)', color: '#fff', opacity: msg.sources.vector_used ? 1 : 0.4}}>Вектор</span>
                        {expandedCypher.has(msg.id + '_sources') ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      </button>
                      {expandedCypher.has(msg.id + '_sources') && (
                        <div style={{fontSize: 12, color: 'var(--text-secondary)', marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6}}>
                          <div><strong>Граф (Neo4j):</strong> {msg.sources.graph_used ? `найдено ${msg.sources.graph_result_count} записей` : 'нет данных'}</div>
                          <div><strong>Вектор (Qdrant):</strong> {msg.sources.vector_used ? 'найдены релевантные фрагменты' : 'нет данных'}</div>
                          {msg.sources.vector_context && (
                            <pre style={{...styles.cypherCode, color: 'var(--text-secondary)', marginTop: 4}}>{msg.sources.vector_context}</pre>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {msg.role === 'assistant' && msg.cypher && (
                    <div style={styles.cypherSection}>
                      <button
                        style={styles.cypherToggle}
                        onClick={() => toggleCypher(msg.id)}
                      >
                        <Database size={12} />
                        <span>Cypher-запрос</span>
                        {msg.resultCount !== undefined && (
                          <span style={styles.resultBadge}>{msg.resultCount} рез.</span>
                        )}
                        {expandedCypher.has(msg.id) ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      </button>
                      {expandedCypher.has(msg.id) && (
                        <pre style={styles.cypherCode}>{msg.cypher}</pre>
                      )}
                    </div>
                  )}

                  <div style={styles.messageTime}>
                    {formatTime(msg.timestamp)}
                    {msg.role === 'assistant' && msg.tokens && (
                      <span style={styles.tokenInfo}>
                        {msg.tokens.total === 0
                          ? ' · из кэша'
                          : ` · ${msg.tokens.total.toLocaleString()} токенов (${msg.tokens.prompt.toLocaleString()} + ${msg.tokens.completion.toLocaleString()})`}
                      </span>
                    )}
                  </div>
                </div>
                {msg.role === 'user' && (
                  <div style={styles.avatarUser}>
                    <User size={18} />
                  </div>
                )}
              </div>
            ))}

            {loading && (
              <div style={{ ...styles.messageRow, justifyContent: 'flex-start' }}>
                <div style={styles.avatarAssistant}>
                  <Bot size={18} />
                </div>
                <div style={{ ...styles.messageBubble, ...styles.assistantBubble }}>
                  <div style={styles.typingIndicator}>
                    <span style={styles.typingDot} />
                    <span style={{ ...styles.typingDot, animationDelay: '0.15s' }} />
                    <span style={{ ...styles.typingDot, animationDelay: '0.3s' }} />
                  </div>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {messages.length > 0 && (
            <button style={styles.clearBtn} onClick={handleClearChat} title="Очистить чат">
               <Trash2 size={14} /> Очистить
            </button>
          )}
        </div>
      </main>

      <div style={styles.inputArea}>
        <div style={styles.inputWrapper}>
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={retrievalMode === 'graph_qa' ? 'Задайте вопрос о вашем графе знаний...' : 'Задайте вопрос по документам...'}
            style={styles.textInput}
            rows={1}
            disabled={loading}
          />
          <button
            style={{
              ...styles.sendBtn,
              ...(loading || !input.trim() ? styles.sendBtnDisabled : {}),
            }}
            onClick={handleSend}
            disabled={loading || !input.trim()}
          >
            <Send size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  layout: {
    height: '100vh',
    display: 'flex',
    flexDirection: 'column',
    background: 'var(--bg-primary)',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '0 24px',
    height: 60,
    background: 'var(--bg-secondary)',
    borderBottom: '1px solid var(--border-primary)',
    flexShrink: 0,
  },
  headerLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
  },
  modeToggle: {
    display: 'flex',
    gap: 4,
    background: 'var(--bg-tertiary)',
    borderRadius: 'var(--radius-sm)',
    padding: 3,
  },
  modeBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: 5,
    padding: '5px 10px',
    border: 'none',
    borderRadius: 'var(--radius-sm)',
    background: 'transparent',
    color: 'var(--text-muted)',
    fontSize: 12,
    fontWeight: 500,
    cursor: 'pointer',
    transition: 'all var(--transition)',
  },
  modeBtnActive: {
    background: 'var(--bg-card)',
    color: 'var(--text-primary)',
    boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
  },
  headerLogo: {
    width: 36,
    height: 36,
    borderRadius: 10,
    background: 'linear-gradient(135deg, #4ecdc4, #6c5ce7)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: '#fff',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 700,
    color: 'var(--text-primary)',
  },
  headerRight: {
    display: 'flex',
    alignItems: 'center',
    gap: 16,
    minWidth: 200,
    justifyContent: 'flex-end',
  },
  navLink: {
    color: 'var(--text-secondary)',
    fontSize: 13,
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    textDecoration: 'none',
  },
  userName: {
    fontSize: 14,
    color: 'var(--text-secondary)',
  },
  logoutBtn: {
    background: 'none',
    color: 'var(--text-muted)',
    padding: 8,
    borderRadius: 8,
    display: 'flex',
    alignItems: 'center',
    transition: 'color var(--transition), background var(--transition)',
  },
  themeBtn: {
    background: 'none',
    color: 'var(--text-muted)',
    padding: 8,
    borderRadius: 8,
    display: 'flex',
    alignItems: 'center',
    transition: 'color var(--transition), background var(--transition)',
  },
  main: {
    flex: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  chatContainer: {
    display: 'flex',
    flexDirection: 'column',
    height: '100%',
  },
  emptyState: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '64px 24px',
    flex: 1,
  },
  emptyIcon: {
    width: 80,
    height: 80,
    borderRadius: 20,
    background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: '#fff',
    marginBottom: 24,
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: 700,
    color: 'var(--text-primary)',
    marginBottom: 8,
  },
  emptyDesc: {
    fontSize: 14,
    color: 'var(--text-secondary)',
    textAlign: 'center',
    maxWidth: 480,
    lineHeight: 1.6,
    marginBottom: 32,
  },
  suggestions: {
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
    width: '100%',
    maxWidth: 480,
  },
  suggestionBtn: {
    padding: '12px 16px',
    background: 'var(--bg-card)',
    border: '1px solid var(--border-primary)',
    borderRadius: 'var(--radius-sm)',
    color: 'var(--text-secondary)',
    fontSize: 13,
    textAlign: 'left',
    transition: 'all var(--transition)',
  },
  messagesArea: {
    flex: 1,
    overflowY: 'auto',
    padding: '24px 24px 12px',
    display: 'flex',
    flexDirection: 'column',
    gap: 16,
  },
  messageRow: {
    display: 'flex',
    alignItems: 'flex-end',
    gap: 8,
  },
  avatarAssistant: {
    width: 32,
    height: 32,
    borderRadius: 8,
    background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: '#fff',
    flexShrink: 0,
  },
  avatarUser: {
    width: 32,
    height: 32,
    borderRadius: 8,
    background: 'var(--bg-tertiary)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: 'var(--text-secondary)',
    flexShrink: 0,
  },
  messageBubble: {
    maxWidth: '70%',
    padding: '12px 16px',
    borderRadius: 12,
    position: 'relative' as const,
  },
  userBubble: {
    background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))',
    color: '#fff',
    borderBottomRightRadius: 4,
  },
  assistantBubble: {
    background: 'var(--bg-card)',
    border: '1px solid var(--border-primary)',
    color: 'var(--text-primary)',
    borderBottomLeftRadius: 4,
  },
  messageContent: {
    fontSize: 14,
    lineHeight: 1.6,
    wordBreak: 'break-word' as const,
  },
  cypherSection: {
    marginTop: 10,
    borderTop: '1px solid var(--border-primary)',
    paddingTop: 8,
  },
  cypherToggle: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    background: 'none',
    color: 'var(--text-muted)',
    fontSize: 11,
    padding: '4px 0',
    width: '100%',
  },
  resultBadge: {
    background: 'var(--bg-tertiary)',
    color: 'var(--accent-info)',
    padding: '1px 6px',
    borderRadius: 8,
    fontSize: 10,
    fontWeight: 600,
  },
  cypherCode: {
    marginTop: 8,
    padding: '10px 12px',
    background: 'var(--bg-input)',
    border: '1px solid var(--border-primary)',
    borderRadius: 'var(--radius-sm)',
    color: 'var(--accent-info)',
    fontSize: 12,
    fontFamily: 'monospace',
    lineHeight: 1.5,
    overflow: 'auto',
    maxHeight: 200,
    margin: 0,
    whiteSpace: 'pre-wrap' as const,
    wordBreak: 'break-all' as const,
  },
  messageTime: {
    fontSize: 10,
    color: 'var(--text-muted)',
    marginTop: 6,
    textAlign: 'right' as const,
  },
  tokenInfo: {
    fontSize: 10,
    color: 'var(--text-muted)',
    opacity: 0.7,
  },
  typingIndicator: {
    display: 'flex',
    gap: 4,
    padding: '4px 0',
  },
  typingDot: {
    width: 8,
    height: 8,
    borderRadius: '50%',
    background: 'var(--text-muted)',
    animation: 'blink 1.4s infinite both',
  },
  inputArea: {
    padding: '16px 24px 20px',
    borderTop: '1px solid var(--border-primary)',
    background: 'var(--bg-secondary)',
    flexShrink: 0,
  },
  inputWrapper: {
    display: 'flex',
    alignItems: 'flex-end',
    gap: 8,
    background: 'var(--bg-input)',
    border: '1px solid var(--border-primary)',
    borderRadius: 'var(--radius-md)',
    padding: '8px 8px 8px 16px',
    transition: 'border-color var(--transition)',
  },
  textInput: {
    flex: 1,
    background: 'none',
    border: 'none',
    color: 'var(--text-primary)',
    fontSize: 14,
    resize: 'none',
    minHeight: 24,
    maxHeight: 120,
    lineHeight: 1.5,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 8,
    background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))',
    color: '#fff',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    transition: 'opacity var(--transition)',
  },
  sendBtnDisabled: {
    opacity: 0.5,
  },
  docSelector: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '8px 24px',
    borderBottom: '1px solid var(--border-primary)',
    background: 'var(--bg-secondary)',
    flexShrink: 0,
    flexWrap: 'wrap' as const,
  },
  docSelect: {
    padding: '5px 10px',
    background: 'var(--bg-input)',
    border: '1px solid var(--border-primary)',
    borderRadius: 'var(--radius-sm)',
    color: 'var(--text-primary)',
    fontSize: 13,
    cursor: 'pointer',
  },
  clearBtn: {
    position: 'absolute' as const,
    top: 12,
    right: 12,
    display: 'flex',
    alignItems: 'center',
    gap: 4,
    padding: '6px 12px',
    background: 'var(--bg-card)',
    border: '1px solid var(--border-primary)',
    borderRadius: 'var(--radius-sm)',
    color: 'var(--text-muted)',
    fontSize: 12,
    zIndex: 10,
  },
};
