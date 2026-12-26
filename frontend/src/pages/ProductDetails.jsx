import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { request } from '../api/client';
import { useCommerce } from '../context/CommerceContext';
import { useAuth } from '../context/AuthContext';
import { useLocalization } from '../context/LocalizationContext';
import {
  getProductDisplayFields,
  getProductImageUrl,
  getReferenceLabel,
  getReferenceLabels,
  PRODUCT_IMAGE_PLACEHOLDER,
} from '../utils/productMapper';
import './ProductDetails.css';

function ProductFact({ label, values, t }) {
  return (
    <div className="product-fact product-fact--chips">
      <span>{t(label)}</span>
      {values.length ? (
        <div className="product-fact-chips">
          {values.map((value, index) => <strong key={`${value}-${index}`}>{t(value) || value}</strong>)}
        </div>
      ) : <strong>{t('Not specified')}</strong>}
    </div>
  );
}

export default function ProductDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const { user } = useAuth();
  const { addToCart, addToWishlist } = useCommerce();
  const { t } = useLocalization();

  useEffect(() => {
    let active = true;

    const loadProduct = async () => {
      setLoading(true);
      setError('');
      setProduct(null);
      setActiveImageIndex(0);
      try {
        const response = await request(`/api/products/${encodeURIComponent(id)}`);
        const payload = await response.json();
        if (!active) return;

        if (!response.ok || !payload?.data) {
          setError(response.status === 404 ? t('Product not found.') : (payload?.message || t('Unable to load this product.')));
          return;
        }
        setProduct(payload.data);
      } catch (err) {
        if (active) setError(t('Unable to connect to ReSellia. Please try again.'));
      } finally {
        if (active) setLoading(false);
      }
    };

    loadProduct();
    return () => { active = false; };
  }, [id]);

  useEffect(() => {
    if (!user?.id || !product?._id) return;

    request('/api/recommendations/activity', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ product_id: product._id, activity_type: 'view' }),
    })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload?.message || 'Unable to record product activity.');
      })
      .catch((activityError) => console.error('Unable to record product view:', activityError));
  }, [product?._id, user?.id]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(''), 2800);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // Detect if this product was listed by the currently signed-in user.
  // product.user_id may be a populated object { _id, name, … } or a raw id string.
  const isOwnProduct = Boolean(
    user && product && (
      String(product.user_id?._id || product.user_id) === String(user.id)
    )
  );

  const handleCart = async () => {
    if (!user) { setNotice(t('Please log in to add products to your cart.')); return; }
    if (isOwnProduct) { setNotice(t('You cannot add your own listing to your cart.')); return; }
    try { await addToCart(product._id || product.id); setNotice(t('Product added to your cart.')); }
    catch (err) { setNotice(err.response?.data?.message || t('Unable to add product to cart.')); }
  };

  const handleBuyNow = async () => {
    if (!user) { setNotice(t('Please log in to buy products.')); return; }
    if (isOwnProduct) { setNotice(t('You cannot purchase your own listing.')); return; }
    try {
      await addToCart(product._id || product.id);
      navigate(`/cart?buyNow=${encodeURIComponent(product._id || product.id)}`);
    } catch (err) {
      if (err.response?.status === 409) navigate(`/cart?buyNow=${encodeURIComponent(product._id || product.id)}`);
      else setNotice(err.response?.data?.message || t('Unable to start purchase.'));
    }
  };

  const handleWishlist = async () => {
    if (!user) { setNotice(t('Please log in to save products to your wishlist.')); return; }
    if (isOwnProduct) { setNotice(t('You cannot add your own listing to your wishlist.')); return; }
    try { await addToWishlist(product._id || product.id); setNotice(t('Product added to your wishlist.')); }
    catch (err) { setNotice(err.response?.data?.message || t('Unable to add product to wishlist.')); }
  };

  const handleBack = () => {
    // Product cards preserve their origin for a reliable fallback. In normal
    // in-app navigation, browser history remains the source of truth.
    const fallback = typeof location.state?.from === 'string' && location.state.from.startsWith('/')
      ? location.state.from
      : '/';
    // React Router marks the first BrowserRouter entry with the `default` key.
    // Use the actual router history whenever this page was reached in-app;
    // only direct visits need the origin/fallback route.
    if (location.key !== 'default') navigate(-1);
    else navigate(fallback, { replace: true });
  };

  if (loading || error || !product) {
    return (
      <main className="product-details-page product-details-state">
        <Link to="/" className="product-details-brand">◆ <span>ReSellia</span></Link>
        <section className="product-state-card" role={error ? 'alert' : 'status'}>
          <div className={error ? 'state-symbol error' : 'state-spinner'}>{error ? '!' : null}</div>
          <h1>{error || (!loading && !product) ? t('Product unavailable') : t('Finding your jewelry...')}</h1>
          <p>{error ? t(error) : t('Loading product details from our marketplace.')}</p>
          {error ? <Link to="/" className="state-home-link">{t('Back to marketplace')}</Link> : null}
        </section>
      </main>
    );
  }

  const display = getProductDisplayFields(product);
  const isActive = display.isAvailable;
  const categories = display.categories;
  const subcategories = getReferenceLabels(product.subcategories);
  const variants = getReferenceLabels(product.variants);
  const variantOptions = getReferenceLabels(product.variant_options);
  const gallery = [product.cover_image, ...(product.more_images || [])].filter(Boolean);
  const activeImage = gallery[activeImageIndex] || product.cover_image;

  return (
    <main className="product-details-page">
      <header className="product-details-nav">
        <Link to="/" className="product-details-brand">◆ <span>ReSellia</span></Link>
        <button type="button" className="back-to-market" onClick={handleBack}>← {t('Go back')}</button>
      </header>

      <div className="product-details-breadcrumb"><Link to="/">{t('Home')}</Link><span>/</span><span>{product.title}</span></div>

      <section className="product-details-layout">
        <div className="product-image-panel">
          <img
            src={getProductImageUrl(activeImage)}
            alt={activeImageIndex === 0 ? product.title : `${product.title} view ${activeImageIndex + 1}`}
            onError={(event) => { event.currentTarget.src = PRODUCT_IMAGE_PLACEHOLDER; }}
          />
          {gallery.length > 1 ? (
            <div className="product-image-gallery" aria-label="Product image gallery">
              {gallery.map((galleryImage, index) => (
                <button
                  type="button"
                  className={index === activeImageIndex ? 'active' : ''}
                  key={`${galleryImage}-${index}`}
                  onClick={() => setActiveImageIndex(index)}
                  aria-label={`Show ${index === 0 ? 'cover image' : `product image ${index + 1}`}`}
                  aria-pressed={index === activeImageIndex}
                >
                  <img
                    src={getProductImageUrl(galleryImage)}
                    alt=""
                    onError={(event) => { event.currentTarget.src = PRODUCT_IMAGE_PLACEHOLDER; }}
                  />
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="product-info-panel">
          <p className="product-eyebrow">{categories.join(' · ') || t('Jewelry')}</p>
          <h1>{product.title}</h1>
          {product.subtitle ? <p className="product-subtitle">{product.subtitle}</p> : null}
          <div className="product-condition-row"><span>{t('Condition')}</span><strong>{t(display.condition)}</strong></div>

          <div className="product-price-row">
            <strong>{display.formattedEffectivePrice}</strong>
            {display.hasDiscount ? <del>{display.formattedOriginalPrice}</del> : null}
            {display.hasDiscount ? <span>{t('Sale')}</span> : null}
          </div>

          <p className="product-description">{product.description || t('No description has been provided for this product yet.')}</p>

          <div className="product-facts">
            <div><span>{t('Sold by')}</span><strong>{display.seller}</strong></div>
            <div><span>{t('Brand')}</span><strong>{t(getReferenceLabel(product.brand_id))}</strong></div>
            <div><span>{t('Type')}</span><strong>{t(getReferenceLabel(product.type_id))}</strong></div>
            <div className="product-fact product-fact--listing-status">
              <span>{t('LISTING STATUS')}</span>
              <span className={`product-listing-badge product-listing-badge--${display.listingStatus.color}`}>
                {t(display.listingStatus.label)}
              </span>
            </div>

            <ProductFact label="Categories" values={categories} t={t} />
            <ProductFact label="Subcategories" values={subcategories} t={t} />
            <ProductFact label="Variants" values={variants} t={t} />
            <ProductFact label="Variant options" values={variantOptions} t={t} />
          </div>

          <div className="product-actions">
            <button
              type="button"
              className="add-cart-button"
              disabled={!isActive || isOwnProduct}
              onClick={handleCart}
              title={isOwnProduct ? t('You cannot purchase your own listing') : undefined}
            >
              <span aria-hidden="true">🛒</span>
              {isActive ? t('Add to Cart') : t('Listing Unavailable')}
            </button>
            <button
              type="button"
              className="buy-now-button"
              disabled={!isActive || isOwnProduct}
              onClick={handleBuyNow}
              title={isOwnProduct ? t('You cannot purchase your own listing') : undefined}
            >
              {t('Buy Now')}
            </button>
            <button
              type="button"
              className="wishlist-button"
              disabled={isOwnProduct}
              onClick={handleWishlist}
              aria-label={t('Add to Wishlist')}
              title={isOwnProduct ? t('You cannot add your own listing to your wishlist') : undefined}
            >
              <span aria-hidden="true">♡</span> {t('Add to Wishlist')}
            </button>
          </div>
        </div>
      </section>

      {notice ? <div className="product-toast" role="status">{notice}</div> : null}
    </main>
  );
}