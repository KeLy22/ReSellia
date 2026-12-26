import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import UserDashboard from './pages/UserDashboard';
import SellerDashboard from './pages/SellerDashboard';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import Home from './pages/Home';
import Contact from './pages/Contact';
import Terms from './pages/Terms';
import Privacy from './pages/Privacy';
import ProductDetails from './pages/ProductDetails';
import SellerAppealPage from './pages/SellerAppealPage';
import WarningDetailsPage from './pages/WarningDetailsPage';
import Cart from './pages/Cart';
import Wishlist from './pages/Wishlist';
import Checkout from './pages/Checkout';
import OrderSuccess from './pages/OrderSuccess';
import { CommerceProvider } from './context/CommerceContext';

const PrivateRoute = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div style={{ background: '#0b0d11', minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#c8953f', fontSize: '16px', fontFamily: 'sans-serif' }}>
        Loading ReSellia...
      </div>
    );
  }
  if (user && (user.isBlocked || user.status === 'Blocked' || user.accountStatus === 'blocked')) {
    return <Navigate to="/login" replace />;
  }
  return user ? children : <Navigate to="/login" replace />;
};

const isSellerUser = (user) => Array.isArray(user?.roles)
  ? user.roles.includes('seller')
  : user?.role === 'seller';

const isAdminUser = (user) => Array.isArray(user?.roles)
  ? user.roles.includes('admin')
  : user?.role === 'admin';

const PublicRoute = ({ children }) => {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return null;
  if (!user) return children;
  if (new URLSearchParams(location.search).get('appealOnly') === '1') return children;
  if (user.isBlocked || user.status === 'Blocked' || user.accountStatus === 'blocked') return children;

  if (isAdminUser(user)) {
    return <Navigate to="/dashboard" replace />;
  }
  const storedWorkspace = localStorage.getItem('resellia_active_workspace');
  if (storedWorkspace === 'seller' && isSellerUser(user)) {
    return <Navigate to="/seller" replace />;
  }
  return <Navigate to="/buyer" replace />;
};

const SellerRouteWrapper = () => {
  const { user } = useAuth();
  if (!isSellerUser(user)) {
    localStorage.setItem('resellia_active_workspace', 'buyer');
    return <Navigate to="/buyer" replace />;
  }
  return <SellerDashboard />;
};

const DashboardEntry = () => {
  const { user } = useAuth();
  if (isAdminUser(user)) {
    return <Dashboard />;
  }
  const storedWorkspace = localStorage.getItem('resellia_active_workspace');
  if (storedWorkspace === 'seller' && isSellerUser(user)) {
    return <Navigate to="/seller" replace />;
  }
  return <Navigate to="/buyer" replace />;
};

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/contact" element={<Contact />} />
      <Route path="/terms" element={<Terms />} />
      <Route path="/privacy" element={<Privacy />} />
      <Route path="/products/:id" element={<ProductDetails />} />
      <Route path="/seller-appeal" element={<SellerAppealPage />} />
      <Route path="/warnings/:notificationId" element={<WarningDetailsPage />} />
      <Route path="/buyer/*" element={<PrivateRoute><UserDashboard /></PrivateRoute>} />
      <Route path="/seller/*" element={<PrivateRoute><SellerRouteWrapper /></PrivateRoute>} />
      <Route path="/cart" element={<PrivateRoute><Cart /></PrivateRoute>} />
      <Route path="/checkout" element={<PrivateRoute><Checkout /></PrivateRoute>} />
      <Route path="/order-success/:id" element={<PrivateRoute><OrderSuccess /></PrivateRoute>} />
      <Route path="/wishlist" element={<PrivateRoute><Wishlist /></PrivateRoute>} />
      <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
      <Route path="/register" element={<PublicRoute><Register /></PublicRoute>} />
      <Route path="/forgot-password" element={<PublicRoute><ForgotPassword /></PublicRoute>} />
      <Route path="/reset-password/:token" element={<PublicRoute><ResetPassword /></PublicRoute>} />
      <Route path="/dashboard/*" element={<PrivateRoute><DashboardEntry /></PrivateRoute>} />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <CommerceProvider>
        <BrowserRouter><AppRoutes /></BrowserRouter>
      </CommerceProvider>
    </AuthProvider>
  );
}
