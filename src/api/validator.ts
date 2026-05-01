import api from './client';

export interface ValidateRequest {
  document_id: string;
  contract_type?: string;
}

export interface FindingItem {
  text: string;
  section?: string | null;
}

export interface CriterionResult {
  criterion_id: number;
  criterion_name: string;
  status: 'OK' | 'WARNING' | 'REJECT';
  summary: string;
  findings: FindingItem[];
  recommendations: string[];
}

export interface ValidationReport {
  id: string;
  document_id: string | null;
  bundle: string[] | null;
  overall_status: 'OK' | 'WARNING' | 'REJECT';
  results: CriterionResult[] | null;
  user_id: number | null;
  created_at: string | null;
}

export interface CriteriaItem {
  id: number;
  name: string;
  description: string | null;
  check_prompt: string;
  ok_condition: string | null;
  warning_condition: string | null;
  reject_condition: string | null;
  order_num: number;
  is_active: boolean;
  contract_type: string;
}

export async function validateContract(data: ValidateRequest): Promise<ValidationReport> {
  const res = await api.post<ValidationReport>('/validator/check', data);
  return res.data;
}

export async function getReport(reportId: string): Promise<ValidationReport> {
  const res = await api.get<ValidationReport>(`/validator/reports/${reportId}`);
  return res.data;
}

export async function getCriteria(contractType?: string): Promise<CriteriaItem[]> {
  const res = await api.get<CriteriaItem[]>('/criteria', {
    params: contractType ? { contract_type: contractType } : undefined,
  });
  return res.data;
}
