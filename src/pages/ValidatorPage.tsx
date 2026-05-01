import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import {
  ShieldCheck, LogOut, Folder, MessageSquare, Network, Sun, Moon,
  CheckCircle, AlertTriangle, XCircle, ChevronDown, ChevronRight, Loader,
} from 'lucide-react';
import { validateContract } from '../api/validator';
import type { ValidationReport, CriterionResult } from '../api/validator';

const STATUS_COLOR: Record<string, string> = {
  OK: 'var(--accent-success, #22c55e)',
  WARNING: '#f59e0b',
  REJECT: 'var(--accent-danger, #ef4444)',
};

const STATUS_BG: Record<string, string> = {
  OK: 'rgba(34,197,94,0.1)',
  WARNING: 'rgba(245,158,11,0.1)',
  REJECT: 'rgba(239,68,68,0.1)',
};

function StatusBadge({ status }: { status: string }) {
  const Icon = status === 'OK' ? CheckCircle : status === 'WARNING' ? AlertTriangle : XCircle;
  return (
    <span style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: 6,
      padding: '4px 12px',
      borderRadius: 20,
      fontSize: 13,
      fontWeight: 700,
      color: STATUS_COLOR[status] || 'var(--text-secondary)',
      background: STATUS_BG[status] || 'var(--bg-tertiary)',
      border: `1px solid ${STATUS_COLOR[status] || 'var(--border-primary)'}`,
      letterSpacing: 0.5,
    }}>
      <Icon size={14} />
      {status}
    </span>
  );
}

function CriterionCard({ result }: { result: CriterionResult }) {
  const [expanded, setExpanded] = useState(false);
  const hasDetails = result.findings.length > 0 || result.recommendations.length > 0;

  return (
    <div style={{
      border: `1px solid var(--border-primary)`,
      borderLeft: `3px solid ${STATUS_COLOR[result.status] || 'var(--border-primary)'}`,
      borderRadius: 'var(--radius-sm)',
      background: 'var(--bg-card)',
      overflow: 'hidden',
    }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '14px 16px',
          cursor: hasDetails ? 'pointer' : 'default',
        }}
        onClick={() => hasDetails && setExpanded((v) => !v)}
      >
        <StatusBadge status={result.status} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 2 }}>
            {result.criterion_name}
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.4 }}>
            {result.summary}
          </div>
        </div>
        {hasDetails && (
          <div style={{ color: 'var(--text-muted)', flexShrink: 0 }}>
            {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          </div>
        )}
      </div>

      {expanded && hasDetails && (
        <div style={{ padding: '0 16px 16px', borderTop: '1px solid var(--border-primary)' }}>
          {result.findings.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                Найдено в договоре
              </div>
              {result.findings.map((f, i) => (
                <div key={i} style={{
                  padding: '8px 12px',
                  background: 'var(--bg-input)',
                  borderRadius: 'var(--radius-sm)',
                  marginBottom: 6,
                  fontSize: 13,
                  color: 'var(--text-secondary)',
                  borderLeft: '2px solid var(--border-primary)',
                }}>
                  {f.section && (
                    <span style={{ fontSize: 11, color: 'var(--text-muted)', display: 'block', marginBottom: 2 }}>
                      {f.section}
                    </span>
                  )}
                  «{f.text}»
                </div>
              ))}
            </div>
          )}

          {result.recommendations.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                Рекомендации
              </div>
              {result.recommendations.map((r, i) => (
                <div key={i} style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                  fontSize: 13,
                  color: 'var(--text-secondary)',
                  marginBottom: 4,
                }}>
                  <span style={{ color: '#f59e0b', flexShrink: 0, marginTop: 1 }}>•</span>
                  {r}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function ValidatorPage() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [documentId, setDocumentId] = useState('');
  const [contractType] = useState('transport');
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<ValidationReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleValidate = async () => {
    if (!documentId.trim()) return;
    setLoading(true);
    setError(null);
    setReport(null);
    try {
      const result = await validateContract({ document_id: documentId.trim(), contract_type: contractType });
      setReport(result);
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { detail?: string } }; message?: string })
        ?.response?.data?.detail || (e as { message?: string })?.message || 'Ошибка валидации';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const okCount = report?.results?.filter((r) => r.status === 'OK').length ?? 0;
  const warnCount = report?.results?.filter((r) => r.status === 'WARNING').length ?? 0;
  const rejectCount = report?.results?.filter((r) => r.status === 'REJECT').length ?? 0;

  return (
    <div style={styles.layout}>
      <header style={styles.header}>
        <div style={styles.headerLeft}>
          <div style={styles.headerLogo}>
            <ShieldCheck size={22} />
          </div>
          <h1 style={styles.headerTitle}>Проверка договора</h1>
        </div>
        <div style={styles.headerRight}>
          <Link to="/" style={styles.navLink}>
            <Folder size={16} /> База знаний
          </Link>
          <Link to="/graph" style={styles.navLink}>
            <Network size={16} /> Граф
          </Link>
          <Link to="/chat" style={styles.navLink}>
            <MessageSquare size={16} /> Чат
          </Link>
          <span style={styles.userName}>{user?.full_name || user?.username}</span>
          <button onClick={toggleTheme} style={styles.iconBtn} title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}>
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button onClick={logout} style={styles.iconBtn} title="Выйти">
            <LogOut size={18} />
          </button>
        </div>
      </header>

      <main style={styles.main}>
        <div style={styles.container}>
          {/* Input card */}
          <div style={styles.card}>
            <h2 style={styles.cardTitle}>Параметры проверки</h2>
            <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' as const }}>
              <div style={{ flex: 1, minWidth: 240 }}>
                <label style={styles.label}>ID документа (s3-префикс)</label>
                <input
                  type="text"
                  value={documentId}
                  onChange={(e) => setDocumentId(e.target.value)}
                  placeholder="например: v2/договор_ТЛ-2024"
                  style={styles.input}
                  onKeyDown={(e) => e.key === 'Enter' && handleValidate()}
                />
              </div>
              <button
                style={{
                  ...styles.primaryBtn,
                  opacity: loading || !documentId.trim() ? 0.6 : 1,
                  cursor: loading || !documentId.trim() ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  whiteSpace: 'nowrap' as const,
                }}
                onClick={handleValidate}
                disabled={loading || !documentId.trim()}
              >
                {loading ? <><Loader size={16} style={{ animation: 'spin 1s linear infinite' }} /> Проверяю...</> : <><ShieldCheck size={16} /> Проверить</>}
              </button>
            </div>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 8 }}>
              Укажите S3-префикс папки с документами. Система проверит договор по 10 критериям.
            </p>
          </div>

          {/* Error */}
          {error && (
            <div style={{ padding: '12px 16px', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 'var(--radius-sm)', color: '#ef4444', fontSize: 14 }}>
              {error}
            </div>
          )}

          {/* Loading */}
          {loading && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, padding: '48px 0' }}>
              <div style={styles.spinner} />
              <p style={{ color: 'var(--text-secondary)', fontSize: 14 }}>
                Проверяю договор по всем критериям... Это может занять 1–2 минуты.
              </p>
            </div>
          )}

          {/* Report */}
          {report && !loading && (
            <>
              {/* Summary */}
              <div style={styles.card}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' as const, gap: 12 }}>
                  <div>
                    <h2 style={styles.cardTitle}>Итог проверки</h2>
                    <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                      {report.document_id} · {report.created_at ? new Date(report.created_at).toLocaleString('ru-RU') : ''}
                    </p>
                  </div>
                  <StatusBadge status={report.overall_status} />
                </div>

                <div style={{ display: 'flex', gap: 16, marginTop: 16, flexWrap: 'wrap' as const }}>
                  <div style={styles.statBox}>
                    <span style={{ fontSize: 24, fontWeight: 700, color: STATUS_COLOR.OK }}>{okCount}</span>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>OK</span>
                  </div>
                  <div style={styles.statBox}>
                    <span style={{ fontSize: 24, fontWeight: 700, color: STATUS_COLOR.WARNING }}>{warnCount}</span>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>WARNING</span>
                  </div>
                  <div style={styles.statBox}>
                    <span style={{ fontSize: 24, fontWeight: 700, color: STATUS_COLOR.REJECT }}>{rejectCount}</span>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>REJECT</span>
                  </div>
                </div>
              </div>

              {/* Criteria results */}
              {report.results && report.results.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {report.results.map((r) => (
                    <CriterionCard key={r.criterion_id} result={r} />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </main>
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
  headerLogo: {
    width: 36,
    height: 36,
    borderRadius: 10,
    background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))',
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
  iconBtn: {
    background: 'none',
    color: 'var(--text-muted)',
    padding: 8,
    borderRadius: 8,
    display: 'flex',
    alignItems: 'center',
    cursor: 'pointer',
  },
  main: {
    flex: 1,
    overflow: 'auto',
    padding: '24px',
  },
  container: {
    maxWidth: 760,
    margin: '0 auto',
    display: 'flex',
    flexDirection: 'column',
    gap: 16,
  },
  card: {
    background: 'var(--bg-card)',
    border: '1px solid var(--border-primary)',
    borderRadius: 'var(--radius-lg)',
    padding: '20px 24px',
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: 600,
    color: 'var(--text-primary)',
    marginBottom: 16,
  },
  label: {
    display: 'block',
    fontSize: 13,
    fontWeight: 500,
    color: 'var(--text-secondary)',
    marginBottom: 6,
  },
  input: {
    width: '100%',
    padding: '10px 12px',
    background: 'var(--bg-input)',
    border: '1px solid var(--border-primary)',
    borderRadius: 'var(--radius-sm)',
    color: 'var(--text-primary)',
    fontSize: 14,
    boxSizing: 'border-box',
  },
  primaryBtn: {
    padding: '10px 20px',
    background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))',
    borderRadius: 'var(--radius-sm)',
    color: '#fff',
    fontSize: 14,
    fontWeight: 600,
    boxShadow: 'var(--shadow-glow)',
    border: 'none',
  },
  statBox: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 4,
    padding: '12px 20px',
    background: 'var(--bg-tertiary)',
    borderRadius: 'var(--radius-sm)',
    minWidth: 80,
  },
  spinner: {
    width: 36,
    height: 36,
    border: '3px solid var(--border-primary)',
    borderTopColor: 'var(--accent-primary)',
    borderRadius: '50%',
    animation: 'spin 0.8s linear infinite',
  },
};
