import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLocalization } from '../context/LocalizationContext';
import { request } from '../api/client';
import ProductCard from '../components/ProductCard';
import { getProductDisplayFields } from '../utils/productMapper';
import './Home.css';


export default function Home() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { t } = useLocalization();
  const [activeCollection, setActiveCollection] = useState('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [stats, setStats] = useState({
    piecesListed: 0,
    happyBuyers: 0,
    trustScore: '',
  });

  useEffect(() => {
    let isCurrent = true;
    const fetchPublicStats = async () => {
      try {
        const res = await request('/api/products/public-stats');
        if (res.ok) {
          const json = await res.json();
          if (isCurrent && json.data) {
            setStats(json.data);
          }
        }
      } catch (err) {
        console.error('Error fetching public stats:', err);
      }
    };

    fetchPublicStats();
    const refreshInterval = window.setInterval(fetchPublicStats, 30000);
    return () => {
      isCurrent = false;
      window.clearInterval(refreshInterval);
    };
  }, []);

  const [categories, setCategories] = useState(['All']);

  useEffect(() => {
    const fetchCategories = async () => {
      try {
        const res = await request('/api/catalog/categories');
        if (res.ok) {
          const json = await res.json();
          const catList = json.data || json || [];
          setCategories(['All', ...catList.map(c => c.title || c.name).filter(Boolean)]);
        }
      } catch (err) {
        console.error('Error fetching categories:', err);
      }
    };
    fetchCategories();
  }, []);

  useEffect(() => {
    const fetchProducts = async () => {
      try {
        setLoading(true);
        const res = await request('/api/products');
        if (res.ok) {
          const json = await res.json();
          setProducts(json.data || json || []);
        } else {
          setError('Failed to fetch products');
        }
      } catch (err) {
        console.error('Error fetching products:', err);
        setError('Network error: ' + err.message);
      } finally {
        setLoading(false);
      }
    };
    fetchProducts();
  }, []);
  // Filter products fetched from the public product API.
  const displayedItems = (() => {
    let list = [];

    if (products && products.length > 0) {
      products.forEach((p) => {
        if (!p._id) return;
        const view = getProductDisplayFields(p);
        list.push({ product: p, ...view, searchText: [view.title, view.subtitle, ...view.categories, view.seller, p.description].filter(Boolean).join(' ').toLowerCase() });
      });
    }

    // Deduplicate by product _id only (not title — different sellers can have same product name)
    const seen = new Set();
    list = list.filter((item) => {
      const key = String(item.product?._id || item.id || '');
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    // Collection / Category Filter
    if (activeCollection !== 'All') {
      const targetCat = activeCollection.trim().toLowerCase();

      const keywords = [targetCat];

      list = list.filter((item) => {
        const p = item.product || {};

        const dbCategoryNames = [
          ...(item.categories || []),
          ...((p.subcategories || []).map((sc) => sc.title || sc.name || sc)),
          p.type_id?.title || p.type_id?.name || p.type_id || '',
          p.brand_id?.title || p.brand_id?.name || p.brand_id || '',
          item.categoryLabel,
        ].filter(Boolean).map((c) => String(c).toLowerCase());

        const textToSearch = [
          ...dbCategoryNames,
          (p.title || '').toLowerCase(),
          (p.subtitle || '').toLowerCase(),
          (p.description || '').toLowerCase(),
          (item.searchText || '').toLowerCase(),
        ].join(' ');

        return keywords.some((kw) => textToSearch.includes(kw));
      });
    }

    // Search term filter
    const query = (searchTerm || '').trim().toLowerCase();
    if (query) {
      list = list.filter((item) => {
        const titleMatch = (item.title || '').toLowerCase().includes(query);
        const searchTxtMatch = (item.searchText || '').toLowerCase().includes(query);
        return titleMatch || searchTxtMatch;
      });
    }

    return list;
  })();

  const collections = categories;

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  return (
    <div className="home-wrapper">
      {/* Navbar */}
      <nav className="home-nav">
        <div className="home-nav-left">
          <div className="home-logo">
            <LogoIcon />
            <span>ReSellia</span>
          </div>
        </div>
        <div className="home-nav-right">
          <div className="home-search">
            <SearchIcon />
            <input
              type="text"
              placeholder={t('Search jhumka, terracotta, mala, churi...')}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          {user ? (
            <>
              <button className="btn-login" onClick={() => navigate('/dashboard')}>{t('Dashboard')}</button>
              <button className="btn-signup" onClick={handleLogout}>{t('Logout')}</button>
            </>
          ) : (
            <>
              <button className="btn-login" onClick={() => navigate('/login')}>{t('Login')}</button>
              <button className="btn-signup" onClick={() => navigate('/register')}>{t('Sign Up')}</button>
            </>
          )}
        </div>
      </nav>

      <section className="hero-section">
        <div className="hero-orb" />
        <div className="hero-content">
          <p className="hero-kicker">{t('Jewelry Resale Marketplace')}</p>
          <h1 className="hero-title">{t('Where Timeless Jewelry Finds New Life')}</h1>
          <p className="hero-sub">
            {t('Browse seller-provided jewelry listings with photos, condition details, pricing, and catalog information in one place.')}
          </p>
          <div className="hero-btns">
            <button className="btn-browse" onClick={() => navigate('/login')}>{t('Browse Jewelry')}</button>
            <button className="btn-seller" onClick={() => navigate('/register')}>{t('Start Selling')}</button>
          </div>
          <div className="hero-metrics">
            <div><strong>{stats.piecesListed ? stats.piecesListed.toLocaleString() : 0}</strong><span>{t('Pieces Listed')}</span></div>
            <div><strong>{stats.happyBuyers ? stats.happyBuyers.toLocaleString() : 0}</strong><span>{t('Happy Buyers')}</span></div>
            <div><strong>{stats.trustScore || '—'}</strong><span>{t('Trust Score')}</span></div>
          </div>
        </div>

        <div className="hero-images">
          <div className="hero-img-grid">
            <div className="hero-img-card main-card">
              <img src="https://images.pexels.com/photos/35137273/pexels-photo-35137273.jpeg?auto=compress&cs=tinysrgb&w=700" alt="jhumka" />
            </div>
            <div className="hero-img-large">
              <img src="https://images.pexels.com/photos/744563/pexels-photo-744563.jpeg?auto=compress&cs=tinysrgb&w=900" alt="terracotta haar" />
            </div>
            <div className="hero-img-small left">
              <img src="https://images.pexels.com/photos/35204635/pexels-photo-35204635.jpeg?auto=compress&cs=tinysrgb&w=600" alt="muktar mala bridal style" />
            </div>
            <div className="hero-img-small right">
              <img src="https://images.pexels.com/photos/28351286/pexels-photo-28351286.jpeg?auto=compress&cs=tinysrgb&w=600" alt="kather churi set" />
            </div>
          </div>
        </div>
      </section>

      <section className="featured-section" id="featured-collection">
        <div className="featured-header">
          <h2>{t('Featured Jewelry')}</h2>
          <a href="#featured-collection">{t('View Local Collection')} &rsaquo;</a>
        </div>

        <div className="chip-row">
          {collections.map((item) => (
            <button
              key={item}
              className={`collection-chip ${activeCollection === item ? 'active' : ''}`}
              type="button"
              onClick={() => setActiveCollection(item)}
            >
              {item}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="loading-state" style={{ textAlign: 'center', padding: '40px', color: '#f2d49a', fontSize: '18px' }}>
            {t('Loading live collections...')}
          </div>
        ) : error ? (
          <div className="error-state" style={{ textAlign: 'center', padding: '40px', color: '#ff6b6b', fontSize: '16px' }}>
            {t(error) || error}
          </div>
        ) : displayedItems.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px 20px', color: '#8898aa' }}>
            <p style={{ fontSize: '18px', fontWeight: '500', color: '#ffffff', marginBottom: '8px' }}>
              {t('No jewelry items found matching')} "{searchTerm}"
            </p>
            <p style={{ fontSize: '14px' }}>Try searching for jhumka, terracotta, mala, bangles, or churi.</p>
          </div>
        ) : (
          <>
            <div className="featured-grid">
              {displayedItems.map((item) => <ProductCard key={item.id || item.title} product={item.product} />)}
            </div>
          </>
        )}
      </section>

      {/* Why Choose ReSellia Section */}
      <section className="why-choose-section">
        <h2>{t('Why Choose ReSellia?')}</h2>
        <div className="features-grid">
          <div className="feature-card">
            <div className="feature-icon">🔒</div>
            <h3>{t('Account Security')}</h3>
            <p>{t('Email verification and optional two-factor authentication help protect user accounts')}</p>
          </div>
          <div className="feature-card">
            <div className="feature-icon">✓</div>
            <h3>{t('Detailed Listings')}</h3>
            <p>{t('Review seller-provided photos, condition, price, and product information')}</p>
          </div>
          <div className="feature-card">
            <div className="feature-icon">💰</div>
            <h3>{t('Visible Pricing')}</h3>
            <p>{t('Compare seller-provided prices and discount information across listings')}</p>
          </div>
          <div className="feature-card">
            <div className="feature-icon">🚚</div>
            <h3>{t('Order Tracking')}</h3>
            <p>{t('Review the status recorded for orders as they move through fulfillment')}</p>
          </div>
        </div>
      </section>

      {/* How ReSellia Works Section */}
      <section className="how-works-section">
        <h2>{t('How ReSellia Works')}</h2>
        <div className="steps-container">
          <div className="step">
            <div className="step-number">1</div>
            <h3>{t('List Your Jewelry')}</h3>
            <p>{t('Upload photos and details of your jewelry pieces')}</p>
          </div>
          <div className="step-arrow">→</div>
          <div className="step">
            <div className="step-number">2</div>
            <h3>{t('Add Product Details')}</h3>
            <p>{t('Describe the condition, price, category, and available options')}</p>
          </div>
          <div className="step-arrow">→</div>
          <div className="step">
            <div className="step-number">3</div>
            <h3>{t('Get Offers')}</h3>
            <p>{t('Receive offers from interested buyers')}</p>
          </div>
          <div className="step-arrow">→</div>
          <div className="step">
            <div className="step-number">4</div>
            <h3>{t('Complete the Order')}</h3>
            <p>{t('Follow the order and payment status recorded in your account')}</p>
          </div>
        </div>
      </section>

      {/* Marketplace capabilities */}
      <section className="testimonials-section">
        <h2>{t('Marketplace Tools')}</h2>
        <div className="testimonials-grid">
          <div className="testimonial-card">
            <div className="testimonial-stars">{t('Catalog')}</div>
            <p>{t('Browse active product records and review the details supplied by each seller.')}</p>
            <strong>{t('Product discovery')}</strong>
          </div>
          <div className="testimonial-card">
            <div className="testimonial-stars">{t('Wishlist')}</div>
            <p>{t('Save products for later and move selected items to your cart.')}</p>
            <strong>{t('Buyer tools')}</strong>
          </div>
          <div className="testimonial-card">
            <div className="testimonial-stars">{t('Seller')}</div>
            <p>{t('Create and manage listings with categories, variants, options, and images.')}</p>
            <strong>{t('Listing management')}</strong>
          </div>
        </div>
      </section>

      {/* Visit Us Section */}
      <section className="visit-us-section">
        <div className="visit-content">
          <div className="contact-card">
            <h3>💎 {t('ReSellia Headquarters')}</h3>
            <p className="location">{t('Sylhet, Bangladesh')}</p>
            <p className="address">{t('Taltola Sylhet')}</p>
            <p className="phone">📞 +880 1700-000000</p>
            <p className="email">✉️ support@resellia.com</p>
            <p className="hours">⏰ {t('Mon-Fri 10 AM - 6 PM')}</p>
          </div>
          <div className="newsletter-card">
            <h3>{t('Subscribe to Our Newsletter')}</h3>
            <p>{t('Get updates on new collections and special offers')}</p>
            <div className="newsletter-form">
              <input type="email" placeholder={t('Enter your email')} />
              <button className="btn-subscribe">{t('Subscribe')}</button>
            </div>
          </div>
        </div>
      </section>

      <footer className="home-footer">
        <div className="footer-content">
          <div className="footer-section">
            <h4>{t('About ReSellia')}</h4>
            <p>{t('A marketplace for browsing, listing, and managing pre-loved jewelry products.')}</p>
          </div>
          <div className="footer-section">
            <h4>{t('Quick Links')}</h4>
            <ul>
              <li><Link to="/contact">{t('Contact us')}</Link></li>
              <li><Link to="/terms">{t('Terms')}</Link></li>
              <li><Link to="/privacy">{t('Privacy')}</Link></li>
            </ul>
          </div>
          <div className="footer-section">
            <h4>{t('Contact')}</h4>
            <p>{t('Sylhet, Bangladesh')}</p>
            <p>+880 1700-000000</p>
            <p>support@resellia.com</p>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© 2026 ReSellia. {t('All rights reserved.')}</span>
        </div>
      </footer>
    </div>
  );
}

function LogoIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 32 32" fill="none">
      <polygon points="16,2 30,10 30,22 16,30 2,22 2,10" fill="url(#hgrad)" />
      <defs>
        <linearGradient id="hgrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f2d49a" />
          <stop offset="100%" stopColor="#9a6b2c" />
        </linearGradient>
      </defs>
      <polygon points="16,8 24,13 24,21 16,26 8,21 8,13" fill="rgba(255,255,255,0.25)" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8898aa" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  );
}
