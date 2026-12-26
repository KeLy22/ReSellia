import axios from 'axios';

export const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/$/, '');

const api = axios.create({
  baseURL: API_BASE_URL,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('resellia_token');
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('resellia_token');
      localStorage.removeItem('resellia_user');
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  },
);

// Keep the existing fetch-style response contract while routing through Axios.
export const request = async (url, options = {}) => {
  const response = await api.request({
    url,
    method: options.method || 'GET',
    headers: options.headers,
    data: options.body instanceof FormData ? options.body : options.body ? JSON.parse(options.body) : undefined,
    validateStatus: () => true,
  });

  return {
    ...response,
    ok: response.status >= 200 && response.status < 300,
    json: async () => response.data,
  };
};

export const getAssetUrl = (assetPath) => {
  if (!assetPath) return '';
  if (/^(data:|https?:\/\/)/i.test(assetPath)) return assetPath;
  return `${API_BASE_URL}${assetPath.startsWith('/') ? '' : '/'}${assetPath}`;
};

export default api;