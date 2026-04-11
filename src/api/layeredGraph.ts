import api from './client';

export interface LayeredGraphNode {
  id: string;
  uid: string;
  labels: string[];
  properties: Record<string, unknown>;
}

export interface LayeredGraphEdge {
  source: string;
  target: string;
  type: string;
  properties: Record<string, unknown>;
}

export interface LayeredGraphDataResponse {
  nodes: LayeredGraphNode[];
  edges: LayeredGraphEdge[];
}

export interface LayerInfo {
  name: string;
  layer_type: string;
  description: string;
  node_types: string[];
}

export interface PropertyInfo {
  name: string;
  type: string;
  required: boolean;
  description: string;
}

export interface NodeTypeResponse {
  node_type: string;
  label: string;
  layer: string;
  description: string;
  properties: PropertyInfo[];
  subtypes: string[];
}

export interface RelationshipTypeInfo {
  rel_type: string;
  source_types: string[];
  target_types: string[];
  description: string;
  properties: PropertyInfo[];
}

export interface PartyInfo {
  name: string;
  role: string;
}

export interface DocumentStats {
  clauses: number;
  entities: number;
  terms: number;
  obligations: number;
  findings: number;
}

export interface DocumentOverviewResponse {
  id: string;
  uid: string;
  doc_id: string;
  title: string;
  doc_subtype: string;
  original_filename: string;
  language: string;
  parties: PartyInfo[];
  stats: DocumentStats;
}

export interface LayeredGraphFilters {
  doc_id?: string | null;
  node_type?: string | null;
  limit?: number;
  offset?: number;
}

export async function getLayers(): Promise<LayerInfo[]> {
  const res = await api.get<{ layers: LayerInfo[] }>('/layered-graph/layers');
  return res.data.layers;
}

export async function getLayeredNodeTypes(): Promise<NodeTypeResponse[]> {
  const res = await api.get<{ node_types: NodeTypeResponse[] }>('/layered-graph/node-types');
  return res.data.node_types;
}

export async function getRelationshipTypes(): Promise<RelationshipTypeInfo[]> {
  const res = await api.get<{ relationship_types: RelationshipTypeInfo[] }>('/layered-graph/relationship-types');
  return res.data.relationship_types;
}

export async function getLayeredDocIds(): Promise<string[]> {
  const res = await api.get<{ doc_ids: string[] }>('/layered-graph/doc-ids');
  return res.data.doc_ids;
}

export async function getDocumentOverview(docId: string): Promise<DocumentOverviewResponse> {
  const res = await api.get<DocumentOverviewResponse>(`/layered-graph/documents/${encodeURIComponent(docId)}`);
  return res.data;
}

export async function getLayerNodes(
  layer: string,
  filters?: LayeredGraphFilters,
): Promise<LayeredGraphNode[]> {
  const params: Record<string, string | number> = {};
  if (filters?.doc_id) params.doc_id = filters.doc_id;
  if (filters?.node_type) params.node_type = filters.node_type;
  if (filters?.limit) params.limit = filters.limit;
  if (filters?.offset) params.offset = filters.offset;
  const res = await api.get<{ nodes: LayeredGraphNode[] }>(`/layered-graph/layers/${layer}/nodes`, { params });
  return res.data.nodes;
}

export async function getLayerEdges(
  layer: string,
  filters?: { doc_id?: string | null; limit?: number },
): Promise<LayeredGraphEdge[]> {
  const params: Record<string, string | number> = {};
  if (filters?.doc_id) params.doc_id = filters.doc_id;
  if (filters?.limit) params.limit = filters.limit;
  const res = await api.get<{ edges: LayeredGraphEdge[] }>(`/layered-graph/layers/${layer}/edges`, { params });
  return res.data.edges;
}

export async function getLayerGraph(
  layer: string,
  filters?: LayeredGraphFilters,
): Promise<LayeredGraphDataResponse> {
  const params: Record<string, string | number> = {};
  if (filters?.doc_id) params.doc_id = filters.doc_id;
  if (filters?.node_type) params.node_type = filters.node_type;
  if (filters?.limit) params.limit = filters.limit;
  const res = await api.get<LayeredGraphDataResponse>(`/layered-graph/layers/${layer}/graph`, { params });
  return res.data;
}

export async function searchLayeredGraph(params: {
  query: string;
  doc_id?: string | null;
  node_type?: string | null;
  layer?: string | null;
  limit?: number;
}): Promise<LayeredGraphNode[]> {
  const res = await api.post<{ results: LayeredGraphNode[] }>('/layered-graph/search', params);
  return res.data.results;
}
