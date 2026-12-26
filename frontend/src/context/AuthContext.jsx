import { createContext, useContext, useState, useEffect } from 'react';
import api from '../api/client';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const initAuth = async () => {
      const token = localStorage.getItem('resellia_token');

      if (token) {
        try {
          // set auth header and fetch current user from server
          const res = await api.get('/api/auth/me');
          if (res.data && res.data.user) {
            setUser(res.data.user);
            localStorage.setItem('resellia_user', JSON.stringify(res.data.user));
          } else {
            // invalid token
            localStorage.removeItem('resellia_token');
            localStorage.removeItem('resellia_user');
            setUser(null);
          }
        } catch (err) {
          console.log('Token invalid or network error, clearing auth');
          localStorage.removeItem('resellia_token');
          localStorage.removeItem('resellia_user');
          setUser(null);
        }
      }

      setLoading(false);
    };

    initAuth();
  }, []);

  useEffect(() => {
    if (!user) return undefined;

    const heartbeat = () => {
      api.post('/api/auth/activity').catch(() => {
        // Authentication recovery remains handled by the normal /me flow.
      });
    };

    heartbeat();
    const intervalId = window.setInterval(heartbeat, 60 * 1000);
    return () => window.clearInterval(intervalId);
  }, [user?.id]);

  // Helper: set user and token into state + localStorage
  const setUserData = (userData, token) => {
    if (token) {
      localStorage.setItem('resellia_token', token);
    }
    if (userData) {
      localStorage.setItem('resellia_user', JSON.stringify(userData));
    }
    setUser(userData || null);
  };

  const login = async (email, password) => {
    const res = await api.post('/api/auth/login', { email, pass: password });
    const { token, user: userData } = res.data;
    if (token && userData) {
      setUserData(userData, token);
    } else if (res.data.appealOnly) {
      localStorage.removeItem('resellia_token');
      localStorage.removeItem('resellia_user');
      setUser(null);
    }
    return res.data;
  };

  const verifyLoginOtp = async (challengeToken, otp) => {
    const res = await api.post('/api/auth/2fa/verify-login-otp', { challengeToken, otp });
    const { token, user: userData } = res.data;
    if (token && userData) {
      setUserData(userData, token);
    }
    return res.data;
  };

  const resendLoginOtp = async (challengeToken) => {
    const res = await api.post('/api/auth/2fa/resend-login-otp', { challengeToken });
    return res.data;
  };

  const register = async (name, email, phone, password) => {
    const res = await api.post('/api/auth/register', { name, email, phone, pass: password });
    return res.data;
  };

  const verifyRegistration = async (verificationId, otp) => {
    const res = await api.post('/api/auth/register/verify', { verificationId, otp });
    const { token, user: userData } = res.data;
    setUserData(userData, token);
    return userData;
  };

  const logout = () => {
    api.post('/api/auth/logout').catch(() => {
      // Local logout must still succeed if the API is unavailable.
    });
    localStorage.removeItem('resellia_token');
    localStorage.removeItem('resellia_user');
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, verifyRegistration, verifyLoginOtp, resendLoginOtp, logout, setUserData }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
