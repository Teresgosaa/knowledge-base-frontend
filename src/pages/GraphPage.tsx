import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import {
  LogOut, Folder, Network, Table2, Filter, X, RefreshCw, ChevronDown, MessageSquare,
  Layers, FileText, Search, ZoomIn, ZoomOut, Sun, Moon,
} from 'lucide-react';
import {
  forceSimulation, forceManyBody, forceLink, forceCenter, forceCollide,
} from 'd3-force';
import * as graphApi from '../api/graph';
import * as layeredApi from '../api/layeredGraph';
import type { LayerInfo, DocumentOverviewResponse, LayeredGraphNode } from '../api/layeredGraph';

interface PopupNode {
  id: string;
  labels: string[];
  properties: Record<string, unknown>;
}

interface SimNode {
  id: string;
  labels: string[];
  properties: Record<string, unknown>;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fx?: number | null;
  fy?: number | null;
}

interface SimEdge {
  source: SimNode | string;
  target: SimNode | string;
  type: string;
}

type ViewMode = 'graph' | 'table';
type DataSource = 'flat' | 'layered';

const LAYER_COLORS: Record<string, string> = {
  document: '#6c5ce7',
  structure: '#00cec9',
  semantic: '#e17055',
  evidence: '#00b894',
};

const PALETTE = [
  '#6c5ce7', '#00cec9', '#e17055', '#00b894', '#fdcb6e',
  '#e84393', '#0984e3', '#d63031', '#55a3e8', '#a29bfe',
  '#ffeaa7', '#fab1a0', '#74b9ff', '#ff7675', '#95e1d3',
  '#f8a5c2', '#63cdda', '#cf6a87', '#786fa6', '#f19066',
  '#3dc1d3', '#e66767', '#303952', '#c44569', '#546de5',
];

function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function buildColorMap(types: string[]): Record<string, string> {
  const map: Record<string, string> = {};
  const sorted = [...types].sort();
  sorted.forEach((t, i) => {
    map[t] = PALETTE[i % PALETTE.length];
  });
  return map;
}

function getNodeColor(labels: string[], colorMap: Record<string, string>): string {
  for (const label of labels) {
    if (colorMap[label]) return colorMap[label];
  }
  return PALETTE[hashStr(labels[0] || 'unknown') % PALETTE.length];
}

const NODE_PAD_X = 16;
const NODE_PAD_Y = 10;
const NODE_LINE_H = 16;
const NODE_FONT = '12px Inter, system-ui, sans-serif';
const NODE_TITLE_FONT = 'bold 12px Inter, system-ui, sans-serif';
const ARROW_SIZE = 8;

function getNodeName(node: { properties?: Record<string, unknown>; id: string }): string {
  const raw = (node.properties?.entity_id || node.properties?.name || node.properties?.title || node.properties?.clause_id || node.properties?.id || node.id) as string;
  return String(raw);
}

function measureNodeWidth(ctx: CanvasRenderingContext2D, node: SimNode): number {
  const label = node.labels[0] || 'Node';
  const name = getNodeName(node);
  ctx.font = NODE_TITLE_FONT;
  const lw = ctx.measureText(label).width;
  ctx.font = NODE_FONT;
  const nw = ctx.measureText(name.length > 22 ? name.slice(0, 20) + '...' : name).width;
  return Math.max(lw, nw) + NODE_PAD_X * 2;
}

const NODE_HEIGHT = NODE_PAD_Y * 2 + NODE_LINE_H * 2 + 2;

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number, r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export default function GraphPage() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [viewMode, setViewMode] = useState<ViewMode>('graph');
  const [dataSource, setDataSource] = useState<DataSource>('flat');
  const [entityTypes, setEntityTypes] = useState<string[]>([]);
  const [entityTypeMapping, setEntityTypeMapping] = useState<Record<string, string>>({});
  const [docIds, setDocIds] = useState<string[]>([]);
  const [selectedEntityType, setSelectedEntityType] = useState<string>('');
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [docIdInput, setDocIdInput] = useState<string>('');
  const [entityValueInput, setEntityValueInput] = useState<string>('');
  const [selectedEntityValue, setSelectedEntityValue] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(true);

  const [nodes, setNodes] = useState<graphApi.NodeRowResponse[]>([]);
  const [graphData, setGraphData] = useState<graphApi.GraphDataResponse | null>(null);

  const [layers, setLayers] = useState<LayerInfo[]>([]);
  const [selectedLayer, setSelectedLayer] = useState<string>('');
  const [layeredNodeTypes, setLayeredNodeTypes] = useState<string[]>([]);
  const [selectedLayerNodeType, setSelectedLayerNodeType] = useState<string>('');
  const [docOverview, setDocOverview] = useState<DocumentOverviewResponse | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [searchResults, setSearchResults] = useState<LayeredGraphNode[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [legendFilter, setLegendFilter] = useState<Set<string>>(new Set());

  const allColorTypes = useMemo(() => {
    if (dataSource === 'layered') {
      return layeredNodeTypes.length > 0 ? layeredNodeTypes : entityTypes;
    }
    return entityTypes;
  }, [dataSource, layeredNodeTypes, entityTypes]);
  const colorMap = useMemo(() => buildColorMap(allColorTypes), [allColorTypes]);

  const filteredGraphData = useMemo(() => {
    if (!graphData) return null;
    if (legendFilter.size === 0) return graphData;
    const filteredNodes = graphData.nodes.filter((n) => n.labels.some((l) => legendFilter.has(l)));
    const nodeIds = new Set(filteredNodes.map((n) => n.id));
    const filteredEdges = graphData.edges.filter((e) => {
      const srcId = typeof e.source === 'string' ? e.source : (e.source as { id: string }).id;
      const tgtId = typeof e.target === 'string' ? e.target : (e.target as { id: string }).id;
      return nodeIds.has(srcId) && nodeIds.has(tgtId);
    });
    return { nodes: filteredNodes, edges: filteredEdges };
  }, [graphData, legendFilter]);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [canvasSize, setCanvasSize] = useState({ width: 800, height: 600 });
  const containerRef = useRef<HTMLDivElement>(null);

  const simNodesRef = useRef<SimNode[]>([]);
  const nodeWidthsRef = useRef<Record<string, number>>({});
  const simRef = useRef<ReturnType<typeof forceSimulation<SimNode>> | null>(null);
  const [transform, setTransform] = useState({ x: 0, y: 0, k: 1 });
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });
  const [dragNodeId, setDragNodeId] = useState<string | null>(null);
  const [dragStartPos, setDragStartPos] = useState<{ x: number; y: number } | null>(null);
  const [popupNode, setPopupNode] = useState<PopupNode | null>(null);
  const [textPopup, setTextPopup] = useState<{ col: string; text: string } | null>(null);

  const currentLayerInfo = useMemo(
    () => layers.find((l) => l.layer_type === selectedLayer),
    [layers, selectedLayer],
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setPopupNode(null);
    setGraphData(null);
    try {
      if (dataSource === 'layered') {
        if (viewMode === 'table') {
          if (selectedLayer) {
            const data = await layeredApi.getLayerNodes(selectedLayer, {
              doc_id: selectedDocId || undefined,
              node_type: selectedLayerNodeType || undefined,
              limit: 200,
            });
            const mapped: graphApi.NodeRowResponse[] = data.map((n) => ({
              id: n.id,
              entity_types: n.labels,
              properties: n.properties,
            }));
            setNodes(mapped);
          } else {
            setNodes([]);
          }
        } else {
          if (selectedLayer) {
            const data = await layeredApi.getLayerGraph(selectedLayer, {
              doc_id: selectedDocId || undefined,
              node_type: selectedLayerNodeType || undefined,
              limit: 300,
            });
            setGraphData({
              nodes: data.nodes.map((n) => ({ id: n.id, labels: n.labels, properties: n.properties })),
              edges: data.edges.map((e) => ({ source: e.source, target: e.target, type: e.type, properties: e.properties })),
            });
          } else {
            setGraphData(null);
          }
        }
      } else {
        if (viewMode === 'table') {
          const data = await graphApi.getNodes({
            entity_type: selectedEntityType || undefined,
            doc_id: selectedDocId || undefined,
            entity_value: selectedEntityValue || undefined,
            limit: 200,
          });
          setNodes(data);
        } else {
          const data = await graphApi.getGraph({
            entity_type: selectedEntityType || undefined,
            doc_id: selectedDocId || undefined,
            entity_value: selectedEntityValue || undefined,
            limit: 300,
          });
          setGraphData(data);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [dataSource, viewMode, selectedLayer, selectedLayerNodeType, selectedEntityType, selectedDocId, selectedEntityValue]);

  useEffect(() => {
    (async () => {
      try {
        const [types, ids, l, nodeTypes, layeredIds, mapping] = await Promise.all([
          graphApi.getEntityTypes().catch(() => []),
          graphApi.getDocIds().catch(() => []),
          layeredApi.getLayers().catch(() => []),
          layeredApi.getLayeredNodeTypes().catch(() => []),
          layeredApi.getLayeredDocIds().catch(() => []),
          graphApi.getEntityTypeMapping().catch(() => ({})),
        ]);
        setEntityTypes(types);
        setEntityTypeMapping(mapping);
        setLayers(l);
        setLayeredNodeTypes(nodeTypes.map((nt) => nt.node_type));
        if (l.length > 0 && !selectedLayer) {
          setSelectedLayer(l[0].layer_type);
        }
        setDocIds([...new Set([...ids, ...layeredIds])].sort());
      } catch {
        // noop
      }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (dataSource === 'flat') {
      if (selectedEntityType) {
        graphApi.getDocIds(selectedEntityType).then(setDocIds).catch(() => setDocIds([]));
      } else {
        graphApi.getDocIds().then(setDocIds).catch(() => setDocIds([]));
      }
    }
  }, [selectedEntityType, dataSource]);

  useEffect(() => {
    if (selectedDocId && dataSource === 'layered') {
      layeredApi.getDocumentOverview(selectedDocId).then(setDocOverview).catch(() => setDocOverview(null));
    } else {
      setDocOverview(null);
    }
  }, [selectedDocId, dataSource]);

  useEffect(() => {
    if (!containerRef.current || viewMode !== 'graph') return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setCanvasSize({
          width: entry.contentRect.width,
          height: entry.contentRect.height,
        });
      }
    });
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [viewMode]);

  const transformRef = useRef(transform);
  transformRef.current = transform;

  const entityTypeMappingRef = useRef(entityTypeMapping);
  entityTypeMappingRef.current = entityTypeMapping;

  useEffect(() => {
    if (!filteredGraphData || viewMode !== 'graph') return;

    if (simRef.current) {
      simRef.current.stop();
    }

    const simNodes: SimNode[] = filteredGraphData.nodes.map((n) => ({
      id: n.id,
      labels: n.labels,
      properties: n.properties,
      x: canvasSize.width / 2 + (Math.random() - 0.5) * 200,
      y: canvasSize.height / 2 + (Math.random() - 0.5) * 200,
      vx: 0,
      vy: 0,
    }));

    const simEdges: SimEdge[] = filteredGraphData.edges.map((e) => ({
      source: e.source,
      target: e.target,
      type: e.type,
    }));

    simNodesRef.current = simNodes;

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    const widths: Record<string, number> = {};
    if (ctx) {
      for (const n of simNodes) {
        widths[n.id] = measureNodeWidth(ctx, n);
      }
    }
    nodeWidthsRef.current = widths;

    const sim = forceSimulation<SimNode>(simNodes)
      .force('charge', forceManyBody<SimNode>().strength(-300))
      .force('link', forceLink<SimNode, SimEdge>(simEdges).id((d) => d.id).distance(120))
      .force('center', forceCenter(canvasSize.width / 2, canvasSize.height / 2))
      .force('collide', forceCollide<SimNode>().radius((d) => (widths[d.id] || 80) / 2 + 20))
      .alphaDecay(0.02)
      .on('tick', () => {
        drawGraphInner();
      });

    simRef.current = sim;

    return () => {
      sim.stop();
    };
  }, [filteredGraphData, viewMode, canvasSize]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    drawGraphInner();
  }, [transform]); // eslint-disable-line react-hooks/exhaustive-deps

  const drawGraphInner = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const simNodes = simNodesRef.current;
    const widths = nodeWidthsRef.current;
    if (!filteredGraphData || simNodes.length === 0) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = canvasSize.width * dpr;
    canvas.height = canvasSize.height * dpr;
    ctx.scale(dpr, dpr);

    ctx.clearRect(0, 0, canvasSize.width, canvasSize.height);
    const cs = getComputedStyle(document.documentElement);
    const canvasBg = cs.getPropertyValue('--canvas-bg').trim();
    const nodeFill = cs.getPropertyValue('--canvas-node-fill').trim();
    const nodeText = cs.getPropertyValue('--canvas-node-text').trim();
    const edgeColor = cs.getPropertyValue('--canvas-edge-color').trim();
    const edgeLabel = cs.getPropertyValue('--canvas-edge-label').trim();
    const arrowColor = cs.getPropertyValue('--canvas-arrow').trim();
    ctx.fillStyle = canvasBg;
    ctx.fillRect(0, 0, canvasSize.width, canvasSize.height);

    const { x: tx, y: ty, k } = transformRef.current;

    ctx.save();
    ctx.translate(tx, ty);
    ctx.scale(k, k);

    const nodeMap = new Map<string, SimNode>();
    for (const n of simNodes) nodeMap.set(n.id, n);

    for (const edge of filteredGraphData.edges) {
      const srcId = typeof edge.source === 'string' ? edge.source : (edge.source as SimNode).id;
      const tgtId = typeof edge.target === 'string' ? edge.target : (edge.target as SimNode).id;
      const from = nodeMap.get(srcId);
      const to = nodeMap.get(tgtId);
      if (!from || !to) continue;

      const fw = widths[from.id] || 80;
      const tw = widths[to.id] || 80;

      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const ux = dx / dist;
      const uy = dy / dist;

      const startX = from.x + ux * (fw / 2 + 4);
      const startY = from.y + uy * (NODE_HEIGHT / 2 + 4);
      const endX = to.x - ux * (tw / 2 + ARROW_SIZE + 4);
      const endY = to.y - uy * (NODE_HEIGHT / 2 + ARROW_SIZE + 4);

      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(endX, endY);
      ctx.strokeStyle = edgeColor;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(endX, endY);
      ctx.lineTo(endX - ARROW_SIZE * ux + ARROW_SIZE * 0.4 * uy, endY - ARROW_SIZE * uy - ARROW_SIZE * 0.4 * ux);
      ctx.lineTo(endX - ARROW_SIZE * ux - ARROW_SIZE * 0.4 * uy, endY - ARROW_SIZE * uy + ARROW_SIZE * 0.4 * ux);
      ctx.closePath();
      ctx.fillStyle = arrowColor;
      ctx.fill();

      const midX = (startX + endX) / 2;
      const midY = (startY + endY) / 2;
      ctx.save();
      ctx.translate(midX, midY);
      let angle = Math.atan2(endY - startY, endX - startX);
      if (angle > Math.PI / 2 || angle < -Math.PI / 2) {
        angle += Math.PI;
      }
      ctx.rotate(angle);
      const edgeLabelText = (edge.properties as Record<string, unknown>)?.keywords as string || edge.type;
      ctx.fillStyle = edgeLabel;
      ctx.font = '10px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(edgeLabelText, 0, -8);
      ctx.restore();
    }

    for (const node of simNodes) {
      const w = widths[node.id] || 80;
      const h = NODE_HEIGHT;
      const x = node.x - w / 2;
      const y = node.y - h / 2;
      const color = getNodeColor(node.labels, colorMap);

      ctx.save();
      ctx.shadowColor = color + '40';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 2;
      roundedRect(ctx, x, y, w, h, 8);
      ctx.fillStyle = nodeFill;
      ctx.fill();
      ctx.restore();

      roundedRect(ctx, x, y, w, h, 8);
      ctx.strokeStyle = color + '80';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const label = entityTypeMappingRef.current[node.labels[0]] || node.labels[0] || 'Node';
      ctx.font = NODE_TITLE_FONT;
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(label, node.x, y + NODE_PAD_Y);

      const name = getNodeName(node);
      const shortName = name.length > 22 ? name.slice(0, 20) + '...' : name;
      ctx.font = NODE_FONT;
      ctx.fillStyle = nodeText;
      ctx.fillText(shortName, node.x, y + NODE_PAD_Y + NODE_LINE_H);
    }

    ctx.restore();
  }, [filteredGraphData, canvasSize, colorMap]);

  const screenToWorld = useCallback((sx: number, sy: number) => {
    const t = transformRef.current;
    return {
      x: (sx - t.x) / t.k,
      y: (sy - t.y) / t.k,
    };
  }, []);

  const getNodeAtScreenPos = useCallback((sx: number, sy: number): string | null => {
    const { x, y } = screenToWorld(sx, sy);
    const simNodes = simNodesRef.current;
    const widths = nodeWidthsRef.current;
    for (let i = simNodes.length - 1; i >= 0; i--) {
      const n = simNodes[i];
      const w = widths[n.id] || 80;
      const h = NODE_HEIGHT;
      if (x >= n.x - w / 2 && x <= n.x + w / 2 && y >= n.y - h / 2 && y <= n.y + h / 2) {
        return n.id;
      }
    }
    return null;
  }, [screenToWorld]);

  const handleCanvasMouseDown = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    setDragStartPos({ x: e.clientX, y: e.clientY });

    const nodeId = getNodeAtScreenPos(sx, sy);
    if (nodeId) {
      setDragNodeId(nodeId);
      const simNode = simNodesRef.current.find((n) => n.id === nodeId);
      if (simNode && simRef.current) {
        simNode.fx = simNode.x;
        simNode.fy = simNode.y;
        simRef.current.alphaTarget(0.3).restart();
      }
    } else {
      setIsPanning(true);
      setPanStart({ x: e.clientX - transform.x, y: e.clientY - transform.y });
    }
  }, [getNodeAtScreenPos, transform]);

  const handleCanvasMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (dragNodeId) {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return;
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const { x, y } = screenToWorld(sx, sy);
      const simNode = simNodesRef.current.find((n) => n.id === dragNodeId);
      if (simNode) {
        simNode.fx = x;
        simNode.fy = y;
      }
    } else if (isPanning) {
      setTransform((prev) => ({
        ...prev,
        x: e.clientX - panStart.x,
        y: e.clientY - panStart.y,
      }));
    }
  }, [dragNodeId, isPanning, panStart, screenToWorld]);

  const handleCanvasMouseUp = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (dragNodeId && dragStartPos) {
      const dist = Math.sqrt(
        (e.clientX - dragStartPos.x) ** 2 + (e.clientY - dragStartPos.y) ** 2,
      );
      if (dist < 5 && graphData) {
        const node = filteredGraphData?.nodes.find((n) => n.id === dragNodeId);
        if (node) {
          setPopupNode({
            id: node.id,
            labels: node.labels,
            properties: node.properties,
          });
        }
      }
      const simNode = simNodesRef.current.find((n) => n.id === dragNodeId);
      if (simNode) {
        simNode.fx = null;
        simNode.fy = null;
      }
      if (simRef.current) {
        simRef.current.alphaTarget(0);
      }
    }
    setDragNodeId(null);
    setIsPanning(false);
    setDragStartPos(null);
  }, [dragNodeId, dragStartPos, filteredGraphData]);

  const handleWheel = useCallback((e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    const zoomFactor = e.deltaY < 0 ? 1.1 : 0.9;
    setTransform((prev) => {
      const newK = Math.max(0.1, Math.min(5, prev.k * zoomFactor));
      const ratio = newK / prev.k;
      return {
        k: newK,
        x: sx - (sx - prev.x) * ratio,
        y: sy - (sy - prev.y) * ratio,
      };
    });
  }, []);

  const handleZoomIn = useCallback(() => {
    const cx = canvasSize.width / 2;
    const cy = canvasSize.height / 2;
    setTransform((prev) => {
      const newK = Math.min(5, prev.k * 1.2);
      const ratio = newK / prev.k;
      return {
        k: newK,
        x: cx - (cx - prev.x) * ratio,
        y: cy - (cy - prev.y) * ratio,
      };
    });
  }, [canvasSize]);

  const handleZoomOut = useCallback(() => {
    const cx = canvasSize.width / 2;
    const cy = canvasSize.height / 2;
    setTransform((prev) => {
      const newK = Math.max(0.1, prev.k * 0.8);
      const ratio = newK / prev.k;
      return {
        k: newK,
        x: cx - (cx - prev.x) * ratio,
        y: cy - (cy - prev.y) * ratio,
      };
    });
  }, [canvasSize]);

  const handleSearch = useCallback(async () => {
    if (!searchInput.trim()) return;
    try {
      const results = await layeredApi.searchLayeredGraph({
        query: searchInput,
        doc_id: selectedDocId || undefined,
        node_type: selectedLayerNodeType || undefined,
        layer: selectedLayer || undefined,
        limit: 50,
      });
      setSearchResults(results);
    } catch {
      setSearchResults([]);
    }
  }, [searchInput, selectedDocId, selectedLayerNodeType, selectedLayer]);

  const clearFilters = () => {
    setSelectedEntityType('');
    setSelectedDocId('');
    setDocIdInput('');
    setEntityValueInput('');
    setSelectedEntityValue('');
    setSelectedLayerNodeType('');
  };

  const applyDocIdFilter = () => {
    setSelectedDocId(docIdInput);
  };

  const applyEntityValueFilter = () => {
    setSelectedEntityValue(entityValueInput);
  };

  const FIXED_COLS = ['id', 'entity_types'] as const;
  const LONG_COLS = new Set(['description', 'text', 'content', 'body', 'summary', 'full_text', 'original_text']);

  const dynamicColumns = useMemo(() => {
    const skip = new Set(['embedding']);
    const keySet = new Set<string>();
    for (const node of nodes) {
      for (const k of Object.keys(node.properties)) {
        if (!skip.has(k)) keySet.add(k);
      }
    }
    return Array.from(keySet).sort((a, b) => a.localeCompare(b));
  }, [nodes]);

  const renderDocOverview = () => {
    if (!docOverview) return null;
    const layerColor = LAYER_COLORS.document;
    return (
      <div style={styles.docOverviewPanel}>
        <div style={{ ...styles.docOverviewHeader, borderColor: layerColor + '40' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ width: 12, height: 12, borderRadius: 3, background: layerColor }} />
            <span style={{ color: 'var(--text-primary)', fontWeight: 700, fontSize: 13 }}>
              {docOverview.title}
            </span>
          </div>
          <button onClick={() => setDocOverview(null)} style={styles.popupCloseBtn}>
            <X size={14} />
          </button>
        </div>
        <div style={styles.docOverviewBody}>
          <div style={styles.popupRow}>
            <span style={styles.popupKey}>Тип</span>
            <span style={{ ...styles.badge, background: layerColor + '30', color: layerColor }}>
              {docOverview.doc_subtype}
            </span>
          </div>
          {docOverview.parties.length > 0 && (
            <div style={styles.popupRow}>
              <span style={styles.popupKey}>Стороны</span>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                {docOverview.parties.map((p, i) => (
                  <span key={i} style={{ ...styles.badge, background: 'var(--badge-bg)', color: 'var(--badge-text)' }}>
                    {p.name} ({p.role})
                  </span>
                ))}
              </div>
            </div>
          )}
          <div style={styles.popupRow}>
            <span style={styles.popupKey}>Статистика</span>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
              {Object.entries(docOverview.stats).map(([key, val]) => (
                <div key={key} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '2px 6px', background: 'var(--stat-bg)', borderRadius: 4 }}>
                  <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>{key}</span>
                  <span style={{ color: 'var(--text-secondary)', fontSize: 11, fontWeight: 600 }}>{val}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderSearchPanel = () => (
    <div style={styles.searchPanel}>
      <div style={{ display: 'flex', gap: 6 }}>
        <input
          type="text"
          placeholder="Поиск узлов..."
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
          style={{ ...styles.input, flex: 1, fontSize: 12 }}
        />
        <button onClick={handleSearch} style={{ ...styles.applyBtn, padding: '6px 12px', fontSize: 12 }}>
          <Search size={14} />
        </button>
      </div>
      {searchResults.length > 0 && (
        <div style={styles.searchResults}>
          {searchResults.map((r) => (
            <div
              key={r.id}
              style={styles.searchResultItem}
              onClick={() => {
                setPopupNode({ id: r.id, labels: r.labels, properties: r.properties });
                setSearchOpen(false);
                setSearchResults([]);
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <div style={{ width: 8, height: 8, borderRadius: 2, background: getNodeColor(r.labels, colorMap) }} />
                <span style={{ color: 'var(--text-primary)', fontSize: 12, fontWeight: 600 }}>
                  {entityTypeMapping[r.labels[0]] || r.labels[0] || 'Node'}
                </span>
              </div>
              <span style={{ color: 'var(--text-secondary)', fontSize: 11 }}>
                {(r.properties.name || r.properties.title || r.id) as string}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const renderTableView = () => (
    <div style={styles.tableWrap}>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ ...styles.table, minWidth: 'max-content' }}>
          <thead>
            <tr>
              {FIXED_COLS.map((col) => (
                <th key={col} style={styles.th}>{col === 'entity_types' ? 'Типы сущностей' : col.toUpperCase()}</th>
              ))}
              {dynamicColumns.map((col) => (
                <th key={col} style={styles.th}>{col}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {nodes.map((node) => (
              <tr key={node.id} style={styles.tr}>
                <td style={styles.td}>
                  <span style={{ ...styles.badge, background: 'var(--badge-bg)', color: 'var(--id-badge-color)', fontSize: 11 }}>
                    {node.id.slice(0, 8)}...
                  </span>
                </td>
                <td style={styles.td}>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {node.entity_types.map((et) => (
                      <span key={et} style={{ ...styles.badge, background: getNodeColor([et], colorMap) + '30', color: getNodeColor([et], colorMap) }}>
                        {entityTypeMapping[et] || et}
                      </span>
                    ))}
                  </div>
                </td>
                {dynamicColumns.map((col) => {
                  const val = node.properties[col];
                  const isLong = LONG_COLS.has(col);
                  return (
                    <td key={col} style={styles.tdCapped}>
                      {val != null ? (
                        <div
                          style={isLong ? styles.cellClampMulti : styles.cellClampSingle}
                          tabIndex={0}
                          role="button"
                          onClick={() => setTextPopup({ col, text: String(val) })}
                          onKeyDown={(e) => { if (e.key === 'Enter') setTextPopup({ col, text: String(val) }); }}
                        >
                          {String(val)}
                        </div>
                      ) : '—'}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {nodes.length === 0 && !loading && (
        <div style={styles.emptyState}>
          <Network size={48} style={{ color: 'var(--text-muted)' }} />
          <p style={{ color: 'var(--text-secondary)', marginTop: 16 }}>
            {dataSource === 'layered' && !selectedLayer ? 'Выберите слой для просмотра данных' : 'Узлы не найдены'}
          </p>
        </div>
      )}
      {textPopup && (
        <div style={styles.textPopupOverlay} onClick={() => setTextPopup(null)}>
          <div style={styles.textPopupCard} onClick={(e) => e.stopPropagation()}>
            <div style={styles.textPopupHeader}>
              <span style={{ color: 'var(--text-primary)', fontWeight: 600, fontSize: 13 }}>{textPopup.col}</span>
              <button onClick={() => setTextPopup(null)} style={styles.popupCloseBtn}>
                <X size={16} />
              </button>
            </div>
            <div style={styles.textPopupBody}>
              {textPopup.text}
            </div>
          </div>
        </div>
      )}
    </div>
  );

  const legendItems = useMemo(() => {
    if (dataSource === 'layered' && selectedLayer) {
      return currentLayerInfo?.node_types || [];
    }
    return allColorTypes;
  }, [dataSource, selectedLayer, currentLayerInfo, allColorTypes]);

  const renderGraphView = () => (
    <div ref={containerRef} style={styles.graphContainer}>
      <canvas
        ref={canvasRef}
        width={canvasSize.width}
        height={canvasSize.height}
        style={{
          width: canvasSize.width,
          height: canvasSize.height,
          cursor: dragNodeId ? 'grabbing' : isPanning ? 'grabbing' : 'grab',
        }}
        onMouseDown={handleCanvasMouseDown}
        onMouseMove={handleCanvasMouseMove}
        onMouseUp={handleCanvasMouseUp}
        onMouseLeave={handleCanvasMouseUp}
        onWheel={handleWheel}
      />
      {graphData && (
        <div style={styles.graphLegend}>
          <span style={{ color: 'var(--text-secondary)', fontSize: 10, fontWeight: 600 }}>Легенда:</span>
          {legendItems.map((et) => {
            const isActive = legendFilter.size === 0 || legendFilter.has(et);
            return (
              <div
                key={et}
                onClick={() => {
                  setLegendFilter((prev) => {
                    const next = new Set(prev);
                    if (next.size === 0) {
                      next.add(et);
                    } else if (next.has(et)) {
                      next.delete(et);
                      if (next.size === 0) return new Set();
                    } else {
                      next.add(et);
                    }
                    if (next.size === legendItems.length) return new Set();
                    return next;
                  });
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 2,
                  cursor: 'pointer',
                  opacity: isActive ? 1 : 0.35,
                  transition: 'opacity 0.15s',
                  userSelect: 'none' as const,
                }}
              >
                <div style={{ width: 7, height: 7, borderRadius: 2, background: getNodeColor([et], colorMap) }} />
                <span style={{ color: 'var(--text-secondary)', fontSize: 9 }}>{entityTypeMapping[et] || et}</span>
              </div>
            );
          })}
          {legendFilter.size > 0 && (
            <button
              onClick={() => setLegendFilter(new Set())}
              style={{ background: 'none', border: 'none', color: 'var(--accent-primary)', fontSize: 9, cursor: 'pointer', padding: 0 }}
            >
              Сбросить
            </button>
          )}
        </div>
      )}
      {graphData && (
        <div style={styles.graphStats}>
          <span style={{ color: 'var(--text-secondary)', fontSize: 11 }}>
            {filteredGraphData ? filteredGraphData.nodes.length : 0} узлов, {filteredGraphData ? filteredGraphData.edges.length : 0} связей — прокрутка для масштабирования, перетаскивайте узлы
          </span>
        </div>
      )}
      {graphData && (
        <div style={styles.zoomControls}>
            <button onClick={handleZoomIn} className="zoom-btn" style={styles.zoomBtn} title="Приблизить">
            <ZoomIn size={18} />
          </button>
            <button onClick={handleZoomOut} className="zoom-btn" style={styles.zoomBtn} title="Отдалить">
            <ZoomOut size={18} />
          </button>
        </div>
      )}
      {(!filteredGraphData || filteredGraphData.nodes.length === 0) && !loading && (
        <div style={styles.emptyState}>
          <Network size={48} style={{ color: 'var(--text-muted)' }} />
          <p style={{ color: 'var(--text-secondary)', marginTop: 16 }}>
            {dataSource === 'layered' && !selectedLayer ? 'Выберите слой для просмотра графа' : 'Данные графа не найдены'}
          </p>
        </div>
      )}
      {popupNode && (
        <div style={styles.popupOverlay} onClick={() => setPopupNode(null)}>
          <div style={styles.popupCard} onClick={(e) => e.stopPropagation()}>
            <div style={styles.popupHeader}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ width: 14, height: 14, borderRadius: 2, background: getNodeColor(popupNode.labels, colorMap) }} />
                <span style={{ color: 'var(--text-primary)', fontWeight: 700, fontSize: 14 }}>
                  {entityTypeMapping[popupNode.labels[0]] || popupNode.labels[0] || 'Node'}
                </span>
              </div>
              <button onClick={() => setPopupNode(null)} style={styles.popupCloseBtn}>
                <X size={16} />
              </button>
            </div>
            <div style={styles.popupBody}>
              <div style={styles.popupRow}>
                <span style={styles.popupKey}>ID</span>
                <span style={styles.popupValue}>{popupNode.id}</span>
              </div>
              <div style={styles.popupRow}>
                <span style={styles.popupKey}>Метки</span>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  {popupNode.labels.map((lbl) => (
                    <span key={lbl} style={{ ...styles.badge, background: getNodeColor([lbl], colorMap) + '30', color: getNodeColor([lbl], colorMap) }}>
                      {entityTypeMapping[lbl] || lbl}
                    </span>
                  ))}
                </div>
              </div>
              {Object.entries(popupNode.properties)
                .filter(([k]) => k !== 'embedding')
                .map(([key, val]) => (
                  <div key={key} style={styles.popupRow}>
                    <span style={styles.popupKey}>{key}</span>
                    <span style={styles.popupValue}>{String(val)}</span>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );

  const activeFilterCount = [
    selectedEntityType,
    selectedDocId,
    selectedEntityValue,
    selectedLayerNodeType,
    selectedLayer && dataSource === 'layered' ? selectedLayer : '',
  ].filter(Boolean).length;

  return (
    <div style={styles.layout}>
      <header style={styles.header}>
        <div style={styles.headerLeft}>
          <div style={styles.headerLogo}>
            <Network size={22} />
          </div>
          <h1 style={styles.headerTitle}>Граф знаний</h1>
        </div>
        <div style={styles.headerRight}>
          <Link to="/" style={{ color: 'var(--text-secondary)', fontSize: 13, display: 'flex', alignItems: 'center', gap: 6, textDecoration: 'none' }}>
            <Folder size={16} /> Папки
          </Link>
          <Link to="/chat" style={{ color: 'var(--text-secondary)', fontSize: 13, display: 'flex', alignItems: 'center', gap: 6, textDecoration: 'none' }}>
            <MessageSquare size={16} /> Чат
          </Link>
          <span style={styles.userName}>{user?.full_name || user?.username}</span>
          <button onClick={toggleTheme} style={styles.logoutBtn} title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}>
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button onClick={logout} className="logout-btn" style={styles.logoutBtn} title="Выйти">
            <LogOut size={18} />
          </button>
        </div>
      </header>

      <div style={styles.toolbar}>
        <div style={{ display: 'flex', gap: 4, background: 'var(--bg-input)', borderRadius: 'var(--radius-sm)', padding: 3 }}>
          <button
            className="view-toggle-btn"
            style={{ ...styles.viewToggleBtn, ...(viewMode === 'graph' ? styles.viewToggleActive : {}) }}
            onClick={() => setViewMode('graph')}
          >
            <Network size={16} /> Граф
          </button>
          <button
            className="view-toggle-btn"
            style={{ ...styles.viewToggleBtn, ...(viewMode === 'table' ? styles.viewToggleActive : {}) }}
            onClick={() => setViewMode('table')}
          >
            <Table2 size={16} /> Таблица
          </button>
        </div>

        <div style={{ width: 1, height: 24, background: 'var(--border-primary)' }} />

        <div style={{ display: 'flex', gap: 4, background: 'var(--bg-input)', borderRadius: 'var(--radius-sm)', padding: 3 }}>
          <button
            className="view-toggle-btn"
            style={{ ...styles.viewToggleBtn, ...(dataSource === 'layered' ? styles.viewToggleActive : {}) }}
            onClick={() => setDataSource('layered')}
          >
            <Layers size={16} /> Слои
          </button>
          <button
            className="view-toggle-btn"
            style={{ ...styles.viewToggleBtn, ...(dataSource === 'flat' ? styles.viewToggleActive : {}) }}
            onClick={() => setDataSource('flat')}
          >
            <FileText size={16} /> Плоский
          </button>
        </div>

        {dataSource === 'layered' && layers.length > 0 && (
          <div style={{ display: 'flex', gap: 2, overflowX: 'auto' }}>
            {layers.map((layer) => (
              <button
                key={layer.layer_type}
                onClick={() => setSelectedLayer(layer.layer_type)}
                style={{
                  ...styles.layerTabBtn,
                  ...(selectedLayer === layer.layer_type ? {
                    background: LAYER_COLORS[layer.layer_type] + '20',
                    color: LAYER_COLORS[layer.layer_type],
                    borderColor: LAYER_COLORS[layer.layer_type] + '60',
                  } : {}),
                }}
                title={layer.description}
              >
                <div style={{
                  width: 8,
                  height: 8,
                  borderRadius: 2,
                  background: selectedLayer === layer.layer_type ? LAYER_COLORS[layer.layer_type] : '#555',
                  flexShrink: 0,
                }} />
                <span>{layer.name}</span>
              </button>
            ))}
          </div>
        )}

        {dataSource === 'layered' && (
          <button
            onClick={() => setSearchOpen(!searchOpen)}
            style={{ ...styles.filterToggleBtn, ...(searchOpen ? { background: 'var(--bg-hover)' } : {}) }}
          >
            <Search size={16} />
          </button>
        )}

        <button
          className="filter-toggle-btn"
          style={{ ...styles.filterToggleBtn, ...(filtersOpen ? { background: 'var(--bg-hover)' } : {}) }}
          onClick={() => setFiltersOpen(!filtersOpen)}
        >
          <Filter size={16} /> Фильтры
          {activeFilterCount > 0 && (
            <span style={styles.filterCount}>{activeFilterCount}</span>
          )}
          <ChevronDown size={14} style={{ transform: filtersOpen ? 'rotate(180deg)' : 'rotate(0)', transition: 'transform 0.2s' }} />
        </button>

        {activeFilterCount > 0 && (
          <button className="clear-filter-btn" style={styles.clearFilterBtn} onClick={clearFilters}>
            <X size={14} /> Сбросить
          </button>
        )}

        <div style={{ marginLeft: 'auto' }}>
          <button className="refresh-btn" style={styles.refreshBtn} onClick={loadData} disabled={loading}>
            <RefreshCw size={16} style={{ animation: loading ? 'spin 0.8s linear infinite' : 'none' }} />
          </button>
        </div>
      </div>

      {searchOpen && dataSource === 'layered' && (
        <div style={styles.searchPanelWrapper}>
          {renderSearchPanel()}
        </div>
      )}

      {filtersOpen && (
        <div style={styles.filterPanel}>
          <div style={styles.filterGroup}>
            <label style={styles.filterLabel}>ID документа</label>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                type="text"
                placeholder="Введите doc_id..."
                value={docIdInput}
                onChange={(e) => setDocIdInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && applyDocIdFilter()}
                style={{ ...styles.input, flex: 1 }}
              />
                <button className="primary-btn" style={styles.applyBtn} onClick={applyDocIdFilter}>
                Применить
              </button>
            </div>
            {docIds.length > 0 && (
              <select
                value={selectedDocId}
                onChange={(e) => { setSelectedDocId(e.target.value); setDocIdInput(e.target.value); }}
                style={{ ...styles.select, marginTop: 6, fontSize: 11 }}
              >
                <option value="">Выберите из существующих...</option>
                {docIds.map((id) => (
                  <option key={id} value={id}>{id}</option>
                ))}
              </select>
            )}
          </div>

          {dataSource === 'layered' && selectedLayer && currentLayerInfo && (
            <div style={styles.filterGroup}>
              <label style={styles.filterLabel}>Тип узла</label>
              <select
                value={selectedLayerNodeType}
                onChange={(e) => setSelectedLayerNodeType(e.target.value)}
                style={styles.select}
              >
                <option value="">All types</option>
                {currentLayerInfo.node_types.map((nt) => (
                  <option key={nt} value={nt}>{nt}</option>
                ))}
              </select>
            </div>
          )}

          {dataSource === 'flat' && (
            <>
              <div style={styles.filterGroup}>
                <label style={styles.filterLabel}>Тип сущности</label>
                <select
                  value={selectedEntityType}
                  onChange={(e) => setSelectedEntityType(e.target.value)}
                  style={styles.select}
                >
                <option value="">Все типы</option>
                  {entityTypes.map((et) => (
                    <option key={et} value={et}>{entityTypeMapping[et] || et}</option>
                  ))}
                </select>
              </div>
              <div style={styles.filterGroup}>
                <label style={styles.filterLabel}>Значение сущности</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    type="text"
                    placeholder="Поиск по названию сущности..."
                    value={entityValueInput}
                    onChange={(e) => setEntityValueInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && applyEntityValueFilter()}
                    style={{ ...styles.input, flex: 1 }}
                  />
                  <button className="primary-btn" style={styles.applyBtn} onClick={applyEntityValueFilter}>
                    Применить
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      <main style={styles.main}>
        {loading ? (
          <div style={styles.emptyState}>
            <div style={styles.spinner} />
            <p style={{ color: 'var(--text-secondary)' }}>Загрузка...</p>
          </div>
        ) : viewMode === 'graph' ? (
          <div style={styles.mainContent}>
            {renderGraphView()}
            {docOverview && renderDocOverview()}
          </div>
        ) : (
          <div style={styles.mainContent}>
            {renderTableView()}
            {docOverview && renderDocOverview()}
          </div>
        )}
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
    minWidth: 200,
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
  toolbar: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    padding: '12px 24px',
    borderBottom: '1px solid var(--border-primary)',
    background: 'var(--bg-secondary)',
    flexShrink: 0,
    overflowX: 'auto',
  },
  viewToggleBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    padding: '6px 14px',
    background: 'transparent',
    color: 'var(--text-secondary)',
    borderRadius: 6,
    fontSize: 13,
    fontWeight: 500,
    transition: 'all var(--transition)',
    whiteSpace: 'nowrap' as const,
  },
  viewToggleActive: {
    background: 'var(--bg-tertiary)',
    color: 'var(--text-primary)',
  },
  layerTabBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    padding: '5px 12px',
    background: 'transparent',
    color: 'var(--text-muted)',
    borderRadius: 6,
    fontSize: 12,
    fontWeight: 500,
    border: '1px solid var(--border-primary)',
    transition: 'all var(--transition)',
    whiteSpace: 'nowrap' as const,
    cursor: 'pointer',
  },
  filterToggleBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    padding: '6px 14px',
    background: 'none',
    color: 'var(--text-secondary)',
    borderRadius: 'var(--radius-sm)',
    fontSize: 13,
    fontWeight: 500,
    transition: 'all var(--transition)',
  },
  filterCount: {
    background: 'var(--accent-primary)',
    color: '#fff',
    borderRadius: 10,
    width: 18,
    height: 18,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 10,
    fontWeight: 700,
  },
  clearFilterBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: 4,
    padding: '6px 12px',
    background: 'rgba(255,107,107,0.1)',
    color: 'var(--accent-danger)',
    borderRadius: 'var(--radius-sm)',
    fontSize: 12,
  },
  refreshBtn: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 36,
    height: 36,
    background: 'var(--bg-tertiary)',
    color: 'var(--text-secondary)',
    borderRadius: 'var(--radius-sm)',
    transition: 'all var(--transition)',
  },
  filterPanel: {
    display: 'flex',
    gap: 20,
    padding: '12px 24px',
    borderBottom: '1px solid var(--border-primary)',
    background: 'var(--bg-card)',
    flexShrink: 0,
    flexWrap: 'wrap',
  },
  filterGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
    minWidth: 200,
  },
  filterLabel: {
    fontSize: 12,
    fontWeight: 600,
    color: 'var(--text-muted)',
    textTransform: 'uppercase' as const,
    letterSpacing: 0.5,
  },
  select: {
    padding: '8px 12px',
    background: 'var(--bg-input)',
    border: '1px solid var(--border-primary)',
    borderRadius: 'var(--radius-sm)',
    color: 'var(--text-primary)',
    fontSize: 13,
    cursor: 'pointer',
  },
  input: {
    padding: '8px 12px',
    background: 'var(--bg-input)',
    border: '1px solid var(--border-primary)',
    borderRadius: 'var(--radius-sm)',
    color: 'var(--text-primary)',
    fontSize: 13,
  },
  applyBtn: {
    padding: '8px 16px',
    background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))',
    borderRadius: 'var(--radius-sm)',
    color: '#fff',
    fontSize: 13,
    fontWeight: 600,
    boxShadow: 'var(--shadow-glow)',
  },
  main: {
    flex: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  mainContent: {
    display: 'flex',
    width: '100%',
    height: '100%',
  },
  graphContainer: {
    flex: 1,
    width: '100%',
    height: '100%',
    position: 'relative',
  },
  graphLegend: {
    position: 'absolute',
    top: 12,
    right: 12,
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
    background: 'var(--bg-card)',
    border: '1px solid var(--border-primary)',
    borderRadius: 'var(--radius-sm)',
    padding: '4px 6px',
    zIndex: 10,
    maxHeight: 400,
    overflowY: 'auto',
  },
  graphStats: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    background: 'var(--bg-card)',
    border: '1px solid var(--border-primary)',
    borderRadius: 'var(--radius-sm)',
    padding: '6px 12px',
    zIndex: 10,
  },
  zoomControls: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
    zIndex: 10,
  },
  zoomBtn: {
    width: 36,
    height: 36,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'var(--bg-card)',
    border: '1px solid var(--border-primary)',
    borderRadius: 'var(--radius-sm)',
    color: 'var(--text-secondary)',
    transition: 'all var(--transition)',
  },
  docOverviewPanel: {
    width: 280,
    height: '100%',
    background: 'var(--bg-card)',
    borderLeft: '1px solid var(--border-primary)',
    overflowY: 'auto',
    flexShrink: 0,
  },
  docOverviewHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '12px 14px',
    borderBottom: '1px solid var(--border-primary)',
  },
  docOverviewBody: {
    padding: '10px 14px 14px',
    display: 'flex',
    flexDirection: 'column' as const,
    gap: 10,
  },
  searchPanelWrapper: {
    padding: '8px 24px',
    borderBottom: '1px solid var(--border-primary)',
    background: 'var(--bg-card)',
  },
  searchPanel: {
    display: 'flex',
    flexDirection: 'column' as const,
    gap: 8,
  },
  searchResults: {
    maxHeight: 200,
    overflowY: 'auto',
    display: 'flex',
    flexDirection: 'column' as const,
    gap: 2,
  },
  searchResultItem: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '6px 10px',
    borderRadius: 6,
    cursor: 'pointer',
    transition: 'background 0.15s',
    background: 'var(--bg-input)',
  },
  tableWrap: {
    flex: 1,
    padding: '0 24px 24px',
    overflow: 'auto',
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse' as const,
    marginTop: 8,
  },
  th: {
    textAlign: 'left' as const,
    padding: '10px 12px',
    fontSize: 12,
    fontWeight: 600,
    color: 'var(--text-muted)',
    textTransform: 'uppercase' as const,
    letterSpacing: 0.5,
    borderBottom: '1px solid var(--border-primary)',
    background: 'var(--bg-secondary)',
    position: 'sticky' as const,
    top: 0,
    zIndex: 1,
  },
  tr: {
    borderBottom: '1px solid var(--border-primary)',
    transition: 'background var(--transition)',
  },
  td: {
    padding: '10px 12px',
    fontSize: 13,
    color: 'var(--text-secondary)',
    verticalAlign: 'top' as const,
  },
  badge: {
    display: 'inline-block',
    padding: '2px 8px',
    borderRadius: 10,
    fontSize: 11,
    fontWeight: 600,
  },
  emptyState: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '64px 24px',
    minHeight: 300,
    width: '100%',
  },
  spinner: {
    width: 32,
    height: 32,
    border: '3px solid var(--border-primary)',
    borderTopColor: 'var(--accent-primary)',
    borderRadius: '50%',
    animation: 'spin 0.8s linear infinite',
  },
  popupOverlay: {
    position: 'absolute' as const,
    inset: 0,
    background: 'rgba(0,0,0,0.4)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 50,
  },
  popupCard: {
    background: 'var(--bg-card)',
    border: '1px solid var(--border-primary)',
    borderRadius: 12,
    minWidth: 320,
    maxWidth: 480,
    maxHeight: '80%',
    overflowY: 'auto' as const,
    boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
  },
  popupHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '14px 18px',
    borderBottom: '1px solid var(--border-primary)',
  },
  popupCloseBtn: {
    background: 'none',
    color: 'var(--text-muted)',
    padding: 4,
    borderRadius: 6,
    display: 'flex',
    alignItems: 'center',
    cursor: 'pointer',
  },
  popupBody: {
    padding: '12px 18px 18px',
    display: 'flex',
    flexDirection: 'column' as const,
    gap: 10,
  },
  popupRow: {
    display: 'flex',
    flexDirection: 'column' as const,
    gap: 2,
  },
  popupKey: {
    fontSize: 11,
    fontWeight: 600,
    color: 'var(--text-muted)',
    textTransform: 'uppercase' as const,
    letterSpacing: 0.5,
  },
  popupValue: {
    fontSize: 13,
    color: 'var(--text-secondary)',
    wordBreak: 'break-all' as const,
  },
  tdCapped: {
    padding: '10px 12px',
    fontSize: 13,
    color: 'var(--text-secondary)',
    verticalAlign: 'top' as const,
    maxWidth: 500,
  },
  cellClampSingle: {
    maxWidth: 500,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap' as const,
    cursor: 'pointer',
  },
  cellClampMulti: {
    maxWidth: 500,
    display: '-webkit-box' as const,
    WebkitLineClamp: 3,
    WebkitBoxOrient: 'vertical' as const,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    wordBreak: 'break-word' as const,
    cursor: 'pointer',
    lineHeight: 1.4,
  },
  textPopupOverlay: {
    position: 'fixed' as const,
    inset: 0,
    background: 'rgba(0,0,0,0.5)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 100,
  },
  textPopupCard: {
    background: 'var(--bg-card)',
    border: '1px solid var(--border-primary)',
    borderRadius: 12,
    width: 600,
    maxWidth: '90vw',
    maxHeight: '80vh',
    display: 'flex',
    flexDirection: 'column' as const,
    boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
  },
  textPopupHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '12px 18px',
    borderBottom: '1px solid var(--border-primary)',
    flexShrink: 0,
  },
  textPopupBody: {
    padding: '14px 18px 18px',
    fontSize: 13,
    color: 'var(--text-secondary)',
    lineHeight: 1.5,
    whiteSpace: 'pre-wrap' as const,
    wordBreak: 'break-word' as const,
    maxHeight: 'calc(10 * 1.5em * 13 + 36px)',
    overflowY: 'auto' as const,
  },
};
