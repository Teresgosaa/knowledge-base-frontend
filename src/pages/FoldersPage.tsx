import { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import '../styles/hover.css';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import {
  FolderPlus, LogOut, Folder, FileText, ChevronRight, ChevronDown,
  Upload, Download, Trash2, Edit3, X, Plus, Search, Network, Zap, RefreshCw, MessageSquare,
  Sun, Moon, ShieldCheck, Clock,
} from 'lucide-react';
import * as api from '../api';

interface FolderNode {
  id: number;
  name: string;
  description: string | null;
  children: FolderNode[];
  files: api.FileResponse[];
  expanded: boolean;
  loaded: boolean;
}

interface ModalState {
  type: 'create-folder' | 'edit-folder' | 'upload-file' | 'confirm-delete' | 'rag-status' | null;
  parentId?: number | null;
  folderId?: number;
  folderName?: string;
  folderDesc?: string;
  fileId?: number;
  fileName?: string;
  target?: 'folder' | 'file';
  ragTaskId?: string;
  ragStatus?: api.TaskStatusResponse | null;
}

export default function FoldersPage() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [folders, setFolders] = useState<FolderNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [modal, setModal] = useState<ModalState>({ type: null });
  const [inputName, setInputName] = useState('');
  const [inputDesc, setInputDesc] = useState('');
  const [uploadingFile, setUploadingFile] = useState<File | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [selectedFolderId, setSelectedFolderId] = useState<number | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; folderId: number; type: 'folder' | 'file'; fileId?: number } | null>(null);
  const [ragProcessing, setRagProcessing] = useState(false);
  const [visionFolders, setVisionFolders] = useState<Set<number>>(new Set());

  const toggleVision = (folderId: number) => {
    setVisionFolders(prev => {
      const next = new Set(prev);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  };
  const ragPollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadChildren = useCallback(async (parentId: number | null): Promise<FolderNode[]> => {
    const items = await api.getFolders(parentId);
    return items.map((f) => ({
      id: f.id,
      name: f.name,
      description: f.description,
      children: [],
      files: [],
      expanded: false,
      loaded: false,
    }));
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const root = await loadChildren(null);
        setFolders(root);
      } finally {
        setLoading(false);
      }
    })();
  }, [loadChildren]);

  useEffect(() => {
    const handler = () => setContextMenu(null);
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  }, []);

  useEffect(() => {
    return () => {
      if (ragPollRef.current) clearInterval(ragPollRef.current);
    };
  }, []);

  const toggleFolder = async (_node: FolderNode, path: number[]) => {
    const newFolders = JSON.parse(JSON.stringify(folders)) as FolderNode[];
    const target = getPathNode(newFolders, path);
    if (!target) return;

    target.expanded = !target.expanded;

    if (!target.loaded) {
      const [children, files] = await Promise.all([
        loadChildren(target.id),
        api.getFiles(target.id).catch(() => [] as api.FileResponse[]),
      ]);
      target.children = children;
      target.files = files;
      target.loaded = true;
    }

    setFolders(newFolders);
  };

  const getPathNode = (nodes: FolderNode[], path: number[]): FolderNode | null => {
    let current = nodes;
    let node: FolderNode | null = null;
    for (const idx of path) {
      node = current[idx];
      if (!node) return null;
      current = node.children;
    }
    return node;
  };

  const refreshFolderChildren = async (parentId: number | null) => {
    if (parentId === null) {
      const root = await loadChildren(null);
      setFolders(root);
    } else {
      const newFolders = JSON.parse(JSON.stringify(folders)) as FolderNode[];
      const findAndRefresh = (nodes: FolderNode[]): boolean => {
        for (const n of nodes) {
          if (n.id === parentId) {
            n.children = [];
            n.files = [];
            n.loaded = false;
            n.expanded = true;
            return true;
          }
          if (findAndRefresh(n.children)) return true;
        }
        return false;
      };
      findAndRefresh(newFolders);
      setFolders(newFolders);
      const node = findNode(newFolders, parentId);
      if (node) {
        const [children, files] = await Promise.all([
          loadChildren(parentId),
          api.getFiles(parentId).catch(() => [] as api.FileResponse[]),
        ]);
        node.children = children;
        node.files = files;
        node.loaded = true;
        setFolders([...newFolders]);
      }
    }
  };

  const findNode = (nodes: FolderNode[], id: number): FolderNode | null => {
    for (const n of nodes) {
      if (n.id === id) return n;
      const found = findNode(n.children, id);
      if (found) return found;
    }
    return null;
  };

  const openCreateFolder = (parentId: number | null) => {
    setModal({ type: 'create-folder', parentId });
    setInputName('');
    setInputDesc('');
  };

  const openEditFolder = (folderId: number, name: string, desc: string | null) => {
    setModal({ type: 'edit-folder', folderId, folderName: name, folderDesc: desc ?? undefined });
    setInputName(name);
    setInputDesc(desc || '');
  };

  const openDeleteConfirm = (target: 'folder' | 'file', id: number, name: string) => {
    setModal({ type: 'confirm-delete', target, folderId: target === 'folder' ? id : undefined, fileId: target === 'file' ? id : undefined, fileName: name });
  };

  const openUploadFile = (folderId: number) => {
    setModal({ type: 'upload-file', folderId });
    setUploadingFile(null);
  };

  const handleCreateFolder = async () => {
    if (!inputName.trim()) return;
    setActionLoading(true);
    try {
      await api.createFolder({ name: inputName.trim(), description: inputDesc.trim() || null, parent_id: modal.parentId });
      await refreshFolderChildren(modal.parentId ?? null);
      setModal({ type: null });
    } catch {
      // handle error
    } finally {
      setActionLoading(false);
    }
  };

  const handleEditFolder = async () => {
    if (!inputName.trim() || !modal.folderId) return;
    setActionLoading(true);
    try {
      const parentId = findParentId(folders, modal.folderId);
      await api.updateFolder(modal.folderId, { name: inputName.trim(), description: inputDesc.trim() || null });
      await refreshFolderChildren(parentId);
      setModal({ type: null });
    } finally {
      setActionLoading(false);
    }
  };

  const handleDelete = async () => {
    setActionLoading(true);
    try {
      if (modal.target === 'folder' && modal.folderId) {
        const parentId = findParentId(folders, modal.folderId);
        await api.deleteFolder(modal.folderId);
        await refreshFolderChildren(parentId);
      } else if (modal.target === 'file' && modal.fileId) {
        const folderId = findFileFolderId(folders, modal.fileId);
        await api.deleteFile(modal.fileId);
        await refreshFolderChildren(folderId);
      }
      setModal({ type: null });
    } finally {
      setActionLoading(false);
    }
  };

  const handleUploadFile = async () => {
    if (!uploadingFile || !modal.folderId) return;
    setActionLoading(true);
    try {
      await api.uploadFile(modal.folderId, uploadingFile);
      await refreshFolderChildren(modal.folderId);
      setModal({ type: null });
    } finally {
      setActionLoading(false);
    }
  };

  const handleDownload = async (fileId: number, originalName: string) => {
    try {
      const url = await api.downloadFile(fileId);
      const a = document.createElement('a');
      a.href = url;
      a.download = originalName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {
      // handle error
    }
  };

  const findParentId = (nodes: FolderNode[], childId: number): number | null => {
    for (const n of nodes) {
      for (const c of n.children) {
        if (c.id === childId) return n.id;
      }
      const found = findParentId(n.children, childId);
      if (found !== null) return found;
    }
    return null;
  };

  const findFileFolderId = (nodes: FolderNode[], fileId: number): number | null => {
    for (const n of nodes) {
      if (n.files.some((f) => f.id === fileId)) return n.id;
      const found = findFileFolderId(n.children, fileId);
      if (found !== null) return found;
    }
    return null;
  };

  const handleRagProcess = async (folderId: number) => {
    setRagProcessing(true);
    try {
      const res = await api.processFolder({ folder_id: folderId, use_vision: visionFolders.has(folderId) });
      setModal({ type: 'rag-status', ragTaskId: res.task_id, ragStatus: null });
      pollRagStatus(res.task_id);
    } catch {
      // handle error
    } finally {
      setRagProcessing(false);
    }
  };

  const pollRagStatus = (taskId: string) => {
    if (ragPollRef.current) clearInterval(ragPollRef.current);
    const poll = async () => {
      try {
        const status = await api.getTaskStatus(taskId);
        setModal((prev) => prev.type === 'rag-status' ? { ...prev, ragStatus: status } : prev);
        if (status.status === 'completed' || status.status === 'failed') {
          if (ragPollRef.current) clearInterval(ragPollRef.current);
        }
      } catch {
        // handle error
      }
    };
    poll();
    ragPollRef.current = setInterval(poll, 3000);
  };

  const refreshRagStatus = async () => {
    if (!modal.ragTaskId) return;
    try {
      const status = await api.getTaskStatus(modal.ragTaskId);
      setModal((prev) => prev.type === 'rag-status' ? { ...prev, ragStatus: status } : prev);
    } catch {
      // handle error
    }
  };

  const formatSize = (bytes: number | null) => {
    if (!bytes) return '—';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const filteredFolders = searchQuery
    ? folders.filter((f) => f.name.toLowerCase().includes(searchQuery.toLowerCase()))
    : folders;

  const renderFolder = (node: FolderNode, path: number[], depth: number = 0) => (
    <div key={node.id}>
      <div
        className="folder-row"
        style={{
          ...styles.folderRow,
          paddingLeft: 16 + depth * 24,
          background: selectedFolderId === node.id ? 'var(--bg-hover)' : 'transparent',
        }}
        onClick={() => setSelectedFolderId(node.id)}
        onContextMenu={(e) => {
          e.preventDefault();
          setContextMenu({ x: e.clientX, y: e.clientY, folderId: node.id, type: 'folder' });
        }}
      >
        <button
          style={styles.chevronBtn}
          onClick={(e) => { e.stopPropagation(); toggleFolder(node, path); }}
        >
          {node.expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </button>
        <Folder size={18} style={{ color: node.expanded ? 'var(--accent-secondary)' : 'var(--text-muted)', flexShrink: 0 }} />
        <span style={styles.folderName}>{node.name}</span>
        {node.description && <span style={styles.folderDesc}>{node.description}</span>}
        <div className="folder-actions" style={styles.folderActions}>
          <button
            className="icon-btn-small"
            style={styles.iconBtnSmall}
            title="Добавить подпапку"
            onClick={(e) => { e.stopPropagation(); openCreateFolder(node.id); }}
          >
            <FolderPlus size={14} />
          </button>
          <button
            className="icon-btn-small"
            style={styles.iconBtnSmall}
            title="Загрузить файл"
            onClick={(e) => { e.stopPropagation(); openUploadFile(node.id); }}
          >
            <Upload size={14} />
          </button>
          <button
            className="icon-btn-small"
            style={{ ...styles.iconBtnSmall, color: visionFolders.has(node.id) ? 'var(--accent-warning, #f59e0b)' : 'var(--text-muted)' }}
            title={visionFolders.has(node.id) ? 'Vision включён (медленно, с изображениями)' : 'Vision выключен (быстро, только текст)'}
            onClick={(e) => { e.stopPropagation(); toggleVision(node.id); }}
          >
            <Clock size={14} />
          </button>
          <button
            className="icon-btn-small"
            style={{ ...styles.iconBtnSmall, color: 'var(--accent-secondary)' }}
            title={`Обработать через RAG ${visionFolders.has(node.id) ? '(Vision)' : '(Fast)'}`}
            onClick={(e) => { e.stopPropagation(); handleRagProcess(node.id); }}
            disabled={ragProcessing}
          >
            <Zap size={14} />
          </button>
          <button
            className="icon-btn-small"
            style={styles.iconBtnSmall}
            title="Редактировать"
            onClick={(e) => { e.stopPropagation(); openEditFolder(node.id, node.name, node.description); }}
          >
            <Edit3 size={14} />
          </button>
           <button
             className="icon-btn-small"
             style={{ ...styles.iconBtnSmall, color: 'var(--accent-danger)' }}
             title="Удалить"
             onClick={(e) => { e.stopPropagation(); openDeleteConfirm('folder', node.id, node.name); }}
           >
             <Trash2 size={14} />
           </button>
         </div>
       </div>

       {node.expanded && node.loaded && (
         <>
           {node.files.map((file) => (
             <div
               key={`file-${file.id}`}
               className="file-row"
               style={{ ...styles.fileRow, paddingLeft: 16 + (depth + 1) * 24 }}
               onContextMenu={(e) => {
                 e.preventDefault();
                 setContextMenu({ x: e.clientX, y: e.clientY, folderId: node.id, type: 'file', fileId: file.id });
               }}
             >
               <div style={{ width: 20, flexShrink: 0 }} />
               <FileText size={16} style={{ color: 'var(--accent-info)', flexShrink: 0 }} />
               <span style={styles.fileName}>{file.original_name}</span>
               <span style={styles.fileSize}>{formatSize(file.size)}</span>
               <div className="folder-actions" style={styles.folderActions}>
                 <button className="icon-btn-small" style={styles.iconBtnSmall} title="Скачать" onClick={() => handleDownload(file.id, file.original_name)}>
                   <Download size={14} />
                 </button>
                 <button
                   className="icon-btn-small"
                   style={{ ...styles.iconBtnSmall, color: 'var(--accent-danger)' }}
                   title="Удалить"
                   onClick={() => openDeleteConfirm('file', file.id, file.original_name)}
                 >
                   <Trash2 size={14} />
                 </button>
               </div>
             </div>
           ))}
           {node.children.map((child, idx) => renderFolder(child, [...path, idx], depth + 1))}
         </>
       )}
     </div>
   );

  return (
    <div style={styles.layout}>
      <header style={styles.header}>
        <div style={styles.headerLeft}>
          <div style={styles.headerLogo}>
            <Folder size={22} />
          </div>
          <h1 style={styles.headerTitle}>База знаний</h1>
        </div>
        <div style={styles.headerCenter}>
          <div style={styles.searchWrap}>
            <Search size={16} style={{ color: 'var(--text-muted)' }} />
            <input
              type="text"
              placeholder="Поиск папок..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={styles.searchInput}
            />
          </div>
        </div>
        <div style={styles.headerRight}>
          <Link to="/graph" style={{ color: 'var(--text-secondary)', fontSize: 13, display: 'flex', alignItems: 'center', gap: 6, textDecoration: 'none' }}>
            <Network size={16} /> Граф
          </Link>
          <Link to="/chat" style={{ color: 'var(--text-secondary)', fontSize: 13, display: 'flex', alignItems: 'center', gap: 6, textDecoration: 'none' }}>
            <MessageSquare size={16} /> Чат
          </Link>
          <Link to="/validator" style={{ color: 'var(--text-secondary)', fontSize: 13, display: 'flex', alignItems: 'center', gap: 6, textDecoration: 'none' }}>
            <ShieldCheck size={16} /> Проверка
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

      <div style={styles.toolbar}>
        <button className="new-folder-btn" style={styles.newFolderBtn} onClick={() => openCreateFolder(null)}>
          <Plus size={18} />
          <span>Новая папка</span>
        </button>
      </div>

      <main style={styles.main}>
        {loading ? (
          <div style={styles.emptyState}>
            <div style={styles.spinner} />
            <p style={{ color: 'var(--text-secondary)' }}>Загрузка...</p>
          </div>
        ) : filteredFolders.length === 0 ? (
          <div style={styles.emptyState}>
            <Folder size={48} style={{ color: 'var(--text-muted)' }} />
            <p style={{ color: 'var(--text-secondary)', marginTop: 16 }}>
              {searchQuery ? 'Папки не найдены' : 'Пока нет папок. Создайте первую!'}
            </p>
          </div>
        ) : (
          <div style={styles.treeContainer}>
            {filteredFolders.map((folder, idx) => renderFolder(folder, [idx]))}
          </div>
        )}
      </main>

      {contextMenu && (
        <div
          style={{
            ...styles.contextMenu,
            top: contextMenu.y,
            left: contextMenu.x,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {contextMenu.type === 'folder' && (
            <>
              <button className="context-item" style={styles.contextItem} onClick={() => { openCreateFolder(contextMenu.folderId); setContextMenu(null); }}>
                <FolderPlus size={14} /> Новая подпапка
              </button>
              <button className="context-item" style={styles.contextItem} onClick={() => { openUploadFile(contextMenu.folderId); setContextMenu(null); }}>
                <Upload size={14} /> Загрузить файл
              </button>
              <button className="context-item" style={styles.contextItem} onClick={() => { handleRagProcess(contextMenu.folderId); setContextMenu(null); }} disabled={ragProcessing}>
                <Zap size={14} /> {ragProcessing ? 'Запуск...' : 'Обработать через RAG'}
              </button>
              <button className="context-item" style={styles.contextItem} onClick={() => {
                const node = findNode(folders, contextMenu.folderId);
                if (node) { openEditFolder(node.id, node.name, node.description); }
                setContextMenu(null);
              }}>
                <Edit3 size={14} /> Переименовать
              </button>
              <button className="context-item" style={{ ...styles.contextItem, color: 'var(--accent-danger)' }} onClick={() => {
                const node = findNode(folders, contextMenu.folderId);
                if (node) openDeleteConfirm('folder', node.id, node.name);
                setContextMenu(null);
              }}>
                <Trash2 size={14} /> Удалить
              </button>
            </>
          )}
          {contextMenu.type === 'file' && contextMenu.fileId && (
            <>
              <button className="context-item" style={styles.contextItem} onClick={() => {
                const node = findNode(folders, contextMenu.folderId);
                const file = node?.files.find((f) => f.id === contextMenu.fileId);
                if (file) handleDownload(file.id, file.original_name);
                setContextMenu(null);
              }}>
                <Download size={14} /> Скачать
              </button>
              <button className="context-item" style={{ ...styles.contextItem, color: 'var(--accent-danger)' }} onClick={() => {
                const node = findNode(folders, contextMenu.folderId);
                const file = node?.files.find((f) => f.id === contextMenu.fileId);
                if (file) openDeleteConfirm('file', file.id, file.original_name);
                setContextMenu(null);
              }}>
                <Trash2 size={14} /> Удалить
              </button>
            </>
          )}
        </div>
      )}

      {modal.type && (
        <div style={styles.overlay} onClick={() => setModal({ type: null })}>
          <div style={styles.modal} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <h2 style={styles.modalTitle}>
                {modal.type === 'create-folder' && 'Создать папку'}
                {modal.type === 'edit-folder' && 'Редактировать папку'}
                {modal.type === 'upload-file' && 'Загрузить файл'}
                {modal.type === 'confirm-delete' && 'Подтвердите удаление'}
                {modal.type === 'rag-status' && 'Статус обработки RAG'}
              </h2>
              <button style={styles.closeBtn} onClick={() => setModal({ type: null })}>
                <X size={18} />
              </button>
            </div>

            {(modal.type === 'create-folder' || modal.type === 'edit-folder') && (
              <div style={styles.modalBody}>
                <div style={styles.field}>
                  <label style={styles.label}>Название</label>
                  <input
                    type="text"
                    value={inputName}
                    onChange={(e) => setInputName(e.target.value)}
                    placeholder="Название папки"
                    style={styles.input}
                    autoFocus
                  />
                </div>
                <div style={styles.field}>
                  <label style={styles.label}>Описание</label>
                  <textarea
                    value={inputDesc}
                    onChange={(e) => setInputDesc(e.target.value)}
                    placeholder="Необязательное описание"
                    style={{ ...styles.input, minHeight: 80, resize: 'vertical' as const }}
                  />
                </div>
                <div style={styles.modalActions}>
                  <button className="cancel-btn" style={styles.cancelBtn} onClick={() => setModal({ type: null })}>Отмена</button>
                  <button
                    className="primary-btn"
                    style={styles.primaryBtn}
                    onClick={modal.type === 'create-folder' ? handleCreateFolder : handleEditFolder}
                    disabled={actionLoading || !inputName.trim()}
                  >
                    {actionLoading ? 'Сохранение...' : modal.type === 'create-folder' ? 'Создать' : 'Сохранить'}
                  </button>
                </div>
              </div>
            )}

            {modal.type === 'upload-file' && (
              <div style={styles.modalBody}>
                <div className="drop-zone" style={styles.dropZone} onClick={() => document.getElementById('file-input')?.click()}>
                  <Upload size={32} style={{ color: 'var(--text-muted)' }} />
                  <p style={{ color: 'var(--text-secondary)', marginTop: 12 }}>
                    {uploadingFile ? uploadingFile.name : 'Нажмите, чтобы выбрать файл'}
                  </p>
                  <input
                    id="file-input"
                    type="file"
                    style={{ display: 'none' }}
                    onChange={(e) => setUploadingFile(e.target.files?.[0] || null)}
                  />
                </div>
                <div style={styles.modalActions}>
                  <button className="cancel-btn" style={styles.cancelBtn} onClick={() => setModal({ type: null })}>Отмена</button>
                  <button className="primary-btn" style={styles.primaryBtn} onClick={handleUploadFile} disabled={actionLoading || !uploadingFile}>
                    {actionLoading ? 'Загрузка...' : 'Загрузить'}
                  </button>
                </div>
              </div>
            )}

            {modal.type === 'confirm-delete' && (
              <div style={styles.modalBody}>
                <p style={{ color: 'var(--text-secondary)' }}>
                  Вы уверены, что хотите удалить <strong style={{ color: 'var(--text-primary)' }}>{modal.fileName}</strong>?
                  {modal.target === 'folder' && ' Это также удалит все подпапки и файлы внутри.'}
                </p>
                <div style={styles.modalActions}>
                  <button className="cancel-btn" style={styles.cancelBtn} onClick={() => setModal({ type: null })}>Отмена</button>
                  <button
                    className="primary-btn"
                    style={{ ...styles.primaryBtn, background: 'var(--accent-danger)' }}
                    onClick={handleDelete}
                    disabled={actionLoading}
                  >
                    {actionLoading ? 'Удаление...' : 'Удалить'}
                  </button>
                </div>
              </div>
            )}

            {modal.type === 'rag-status' && (
              <div style={styles.modalBody}>
                <div style={{ marginBottom: 16 }}>
                  <div style={{ ...styles.label, marginBottom: 4 }}>ID задачи</div>
                  <div style={{ fontSize: 13, color: 'var(--text-primary)', fontFamily: 'monospace' }}>{modal.ragTaskId}</div>
                </div>
                {modal.ragStatus ? (
                  <>
                    <div style={{ marginBottom: 12 }}>
                      <div style={{ ...styles.label, marginBottom: 4 }}>Статус</div>
                      <span style={{
                        fontSize: 14,
                        fontWeight: 600,
                        color: modal.ragStatus.status === 'completed'
                          ? 'var(--accent-success, #22c55e)'
                          : modal.ragStatus.status === 'failed'
                            ? 'var(--accent-danger)'
                            : 'var(--accent-secondary)',
                      }}>
                        {modal.ragStatus.status.toUpperCase()}
                      </span>
                    </div>
                    {modal.ragStatus.total_files !== null && (
                      <div style={{ marginBottom: 12 }}>
                        <div style={{ ...styles.label, marginBottom: 4 }}>Всего файлов</div>
                        <span style={{ fontSize: 14, color: 'var(--text-primary)' }}>{modal.ragStatus.total_files}</span>
                      </div>
                    )}
                    {modal.ragStatus.error && (
                      <div style={{ marginBottom: 12 }}>
                        <div style={{ ...styles.label, marginBottom: 4 }}>Ошибка</div>
                        <span style={{ fontSize: 13, color: 'var(--accent-danger)' }}>{modal.ragStatus.error}</span>
                      </div>
                    )}
                    {modal.ragStatus.result && (
                      <div style={{ marginBottom: 12 }}>
                        <div style={{ ...styles.label, marginBottom: 4 }}>Результат</div>
                        <pre style={{ fontSize: 12, color: 'var(--text-secondary)', background: 'var(--bg-input)', padding: 12, borderRadius: 'var(--radius-sm)', overflow: 'auto', maxHeight: 200, margin: 0 }}>
                          {JSON.stringify(modal.ragStatus.result, null, 2)}
                        </pre>
                      </div>
                    )}
                  </>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '16px 0' }}>
                    <div style={styles.spinner} />
                    <span style={{ color: 'var(--text-secondary)', fontSize: 14 }}>Получение статуса...</span>
                  </div>
                )}
                <div style={styles.modalActions}>
                  <button className="cancel-btn" style={styles.cancelBtn} onClick={() => { if (ragPollRef.current) clearInterval(ragPollRef.current); setModal({ type: null }); }}>Закрыть</button>
                  <button
                    className="primary-btn"
                    style={styles.primaryBtn}
                    onClick={refreshRagStatus}
                    disabled={!modal.ragTaskId}
                  >
                    <RefreshCw size={14} /> Обновить
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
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
    minWidth: 200,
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
  headerCenter: {
    flex: 1,
    display: 'flex',
    justifyContent: 'center',
    padding: '0 32px',
  },
  searchWrap: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '8px 14px',
    background: 'var(--bg-input)',
    border: '1px solid var(--border-primary)',
    borderRadius: 'var(--radius-sm)',
    width: '100%',
    maxWidth: 400,
  },
  searchInput: {
    background: 'none',
    border: 'none',
    color: 'var(--text-primary)',
    fontSize: 14,
    width: '100%',
  },
  headerRight: {
    display: 'flex',
    alignItems: 'center',
    gap: 16,
    minWidth: 200,
    justifyContent: 'flex-end',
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
  toolbar: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    padding: '12px 24px',
    borderBottom: '1px solid var(--border-primary)',
    background: 'var(--bg-secondary)',
    flexShrink: 0,
  },
  newFolderBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '8px 16px',
    background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))',
    borderRadius: 'var(--radius-sm)',
    color: '#fff',
    fontSize: 14,
    fontWeight: 600,
    boxShadow: 'var(--shadow-glow)',
  },
  main: {
    flex: 1,
    overflow: 'auto',
    padding: '16px 24px',
  },
  treeContainer: {
    display: 'flex',
    flexDirection: 'column',
  },
  folderRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '8px 12px',
    borderRadius: 'var(--radius-sm)',
    cursor: 'pointer',
    transition: 'background var(--transition)',
    userSelect: 'none' as const,
  },
  chevronBtn: {
    background: 'none',
    color: 'var(--text-muted)',
    padding: 2,
    display: 'flex',
    alignItems: 'center',
    flexShrink: 0,
  },
  folderName: {
    fontSize: 14,
    fontWeight: 500,
    color: 'var(--text-primary)',
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap' as const,
  },
  folderDesc: {
    fontSize: 12,
    color: 'var(--text-muted)',
    maxWidth: 200,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap' as const,
  },
  folderActions: {
    display: 'flex',
    gap: 4,
    opacity: 0,
    transition: 'opacity var(--transition)',
    marginLeft: 'auto',
    flexShrink: 0,
  },
  iconBtnSmall: {
    background: 'none',
    color: 'var(--text-muted)',
    padding: 4,
    borderRadius: 4,
    display: 'flex',
    alignItems: 'center',
    transition: 'color var(--transition), background var(--transition)',
  },
  fileRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '6px 12px',
    borderRadius: 'var(--radius-sm)',
    cursor: 'pointer',
    transition: 'background var(--transition)',
  },
  fileName: {
    fontSize: 13,
    color: 'var(--text-secondary)',
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap' as const,
  },
  fileSize: {
    fontSize: 12,
    color: 'var(--text-muted)',
    flexShrink: 0,
  },
  emptyState: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '64px 24px',
  },
  spinner: {
    width: 32,
    height: 32,
    border: '3px solid var(--border-primary)',
    borderTopColor: 'var(--accent-primary)',
    borderRadius: '50%',
    animation: 'spin 0.8s linear infinite',
  },
  contextMenu: {
    position: 'fixed' as const,
    zIndex: 1000,
    background: 'var(--bg-tertiary)',
    border: '1px solid var(--border-primary)',
    borderRadius: 'var(--radius-sm)',
    boxShadow: 'var(--shadow-lg)',
    padding: 4,
    minWidth: 160,
  },
  contextItem: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    width: '100%',
    padding: '8px 12px',
    background: 'none',
    color: 'var(--text-primary)',
    fontSize: 13,
    borderRadius: 6,
    transition: 'background var(--transition)',
  },
  overlay: {
    position: 'fixed' as const,
    inset: 0,
    background: 'rgba(0,0,0,0.6)',
    backdropFilter: 'blur(4px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 100,
  },
  modal: {
    background: 'var(--bg-card)',
    border: '1px solid var(--border-primary)',
    borderRadius: 'var(--radius-lg)',
    boxShadow: 'var(--shadow-lg)',
    width: '100%',
    maxWidth: 440,
  },
  modalHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '20px 24px 0',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 600,
    color: 'var(--text-primary)',
  },
  closeBtn: {
    background: 'none',
    color: 'var(--text-muted)',
    padding: 4,
    display: 'flex',
    alignItems: 'center',
  },
  modalBody: {
    padding: '20px 24px 24px',
  },
  field: {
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
  },
  dropZone: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '40px 24px',
    border: '2px dashed var(--border-primary)',
    borderRadius: 'var(--radius-md)',
    cursor: 'pointer',
    transition: 'border-color var(--transition)',
    marginBottom: 16,
  },
  modalActions: {
    display: 'flex',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 8,
  },
  cancelBtn: {
    padding: '10px 20px',
    background: 'var(--bg-tertiary)',
    borderRadius: 'var(--radius-sm)',
    color: 'var(--text-secondary)',
    fontSize: 14,
  },
  primaryBtn: {
    padding: '10px 20px',
    background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))',
    borderRadius: 'var(--radius-sm)',
    color: '#fff',
    fontSize: 14,
    fontWeight: 600,
    boxShadow: 'var(--shadow-glow)',
  },
};
