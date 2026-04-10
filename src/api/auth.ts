import axios from 'axios';

export interface LoginRequest {
  username: string;
  password: string;
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
}

export interface UserResponse {
  id: number;
  email: string;
  username: string;
  full_name: string | null;
  is_active: boolean;
  is_superuser: boolean;
  created_at: string;
  last_login: string | null;
}

export async function login(data: LoginRequest): Promise<TokenResponse> {
  const formData = new URLSearchParams();
  formData.append('username', data.username);
  formData.append('password', data.password);

  const res = await axios.post<TokenResponse>('/api/auth/login/', formData, {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    withCredentials: true,
  });

  return res.data;
}

export async function logout(): Promise<void> {
  await axios.post('/api/auth/logout/', null, { withCredentials: true });
}

export async function getMe(): Promise<UserResponse> {
  const token = localStorage.getItem('access_token');
  const res = await axios.get<UserResponse>('/api/auth/me/', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.data;
}
