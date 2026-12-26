import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import api from '../api/client';
import { useAuth } from './AuthContext';
import { getProductDisplayFields } from '../utils/productMapper';

const CommerceContext = createContext(null);

const unwrap = (response) => response.data?.data || { items: [] };

export function CommerceProvider({ children }) {
  const { user, loading: authLoading } = useAuth();
  const [cart, setCart] = useState({ items: [], subtotal: 0 });
  const [wishlist, setWishlist] = useState({ items: [] });
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!user) {
      setCart({ items: [], subtotal: 0 });
      setWishlist({ items: [] });
      return;
    }
    setLoading(true);
    try {
      const [cartResponse, wishlistResponse] = await Promise.all([
        api.get('/api/cart'),
        api.get('/api/wishlist'),
      ]);
      setCart(unwrap(cartResponse));
      setWishlist(unwrap(wishlistResponse));
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authLoading) refresh().catch(() => undefined);
  }, [authLoading, refresh]);

  const addToCart = useCallback(async (productId) => {
    const response = await api.post('/api/cart/items', { product_id: productId });
    setCart(unwrap(response));
    return response.data;
  }, []);

  const updateCartItemQty = useCallback(async (itemId, quantity) => {
    const response = await api.patch(`/api/cart/items/${itemId}`, { quantity });
    setCart(unwrap(response));
  }, []);

  const removeFromCart = useCallback(async (itemId) => {
    const response = await api.delete(`/api/cart/items/${itemId}`);
    setCart(unwrap(response));
  }, []);

  const clearCart = useCallback(async () => {
    const response = await api.delete('/api/cart');
    setCart(unwrap(response));
  }, []);

  const addToWishlist = useCallback(async (productId) => {
    const response = await api.post('/api/wishlist/items', { product_id: productId });
    setWishlist(unwrap(response));
    return response.data;
  }, []);

  const removeFromWishlist = useCallback(async (itemId) => {
    const response = await api.delete(`/api/wishlist/items/${itemId}`);
    setWishlist(unwrap(response));
  }, []);

  // Places an order and removes only the purchased cart items on success.
  const placeOrder = useCallback(async (shippingData, paymentMethod, extraData = {}) => {
    const response = await api.post('/api/orders/checkout', {
      ...shippingData,
      payment_method: paymentMethod,
      ...extraData,
    });
    if (response.data?.success) {
      const purchasedIds = new Set((extraData.cart_item_ids || []).map(String));
      setCart((current) => {
        const items = current.items.filter((item) => !purchasedIds.has(String(item._id)));
        const subtotal = items.reduce((sum, item) => {
          const display = getProductDisplayFields(item.product_id || {});
          return sum + (display.effectivePrice || 0) * (item.quantity || 1);
        }, 0);
        return { ...current, items, subtotal };
      });
      refresh().catch((error) => {
        console.error('Unable to refresh cart after checkout:', error);
      });
    }
    return response.data;
  }, [refresh]);

  const value = useMemo(() => ({
    cart,
    wishlist,
    loading,
    cartCount: cart.items.length,
    wishlistCount: wishlist.items.length,
    refresh,
    addToCart,
    updateCartItemQty,
    removeFromCart,
    clearCart,
    addToWishlist,
    removeFromWishlist,
    placeOrder,
  }), [cart, wishlist, loading, refresh, addToCart, updateCartItemQty, removeFromCart, clearCart, addToWishlist, removeFromWishlist, placeOrder]);

  return <CommerceContext.Provider value={value}>{children}</CommerceContext.Provider>;
}

export const useCommerce = () => useContext(CommerceContext);