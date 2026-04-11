import api from './client';

export interface GraphNode {
  id: string;
  labels: string[];
  properties: Record<string, unknown>;
}

export interface GraphEdge {
  source: string;
  target: string;
  type: string;
  properties: Record<string, unknown>;
}

export interface GraphDataResponse {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface NodeRowResponse {
  id: string;
  entity_types: string[];
  properties: Record<string, unknown>;
}

export interface EntityTypesResponse {
  entity_types: string[];
}

export interface EntityTypeMappingResponse {
  mapping: Record<string, string>;
}

export interface DocIdsResponse {
  doc_ids: string[];
}

export interface GraphFilters {
  entity_type?: string | null;
  doc_id?: string | null;
  entity_value?: string | null;
  limit?: number;
  offset?: number;
}

export async function getEntityTypes(): Promise<string[]> {
  const res = await api.get<EntityTypesResponse>('/graph/entity-types');
  return res.data.entity_types;
}

export async function getEntityTypeMapping(): Promise<Record<string, string>> {
  const res = await api.get<EntityTypeMappingResponse>('/graph/entity-type-mapping');
  return res.data.mapping;
}

export async function getDocIds(entityType?: string | null): Promise<string[]> {
  const params: Record<string, string> = {};
  if (entityType) params.entity_type = entityType;
  const res = await api.get<DocIdsResponse>('/graph/doc-ids', { params });
  return res.data.doc_ids;
}

export async function getNodes(filters?: GraphFilters): Promise<NodeRowResponse[]> {
  const params: Record<string, string | number> = {};
  if (filters?.entity_type) params.entity_type = filters.entity_type;
  if (filters?.doc_id) params.doc_id = filters.doc_id;
  if (filters?.entity_value) params.entity_value = filters.entity_value;
  if (filters?.limit) params.limit = filters.limit;
  if (filters?.offset) params.offset = filters.offset;
  const res = await api.get<NodeRowResponse[]>('/graph/nodes', { params });
  return res.data;
}

export async function getGraph(filters?: GraphFilters): Promise<GraphDataResponse> {
  const params: Record<string, string | number> = {};
  if (filters?.entity_type) params.entity_type = filters.entity_type;
  if (filters?.doc_id) params.doc_id = filters.doc_id;
  if (filters?.entity_value) params.entity_value = filters.entity_value;
  if (filters?.limit) params.limit = filters.limit;
  const res = await api.get<GraphDataResponse>('/graph/graph', { params });
  return res.data;
}
