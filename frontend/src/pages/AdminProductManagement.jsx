import React, { useState, useMemo } from 'react';
import { getAssetUrl } from '../api/client';
import './AdminProductManagement.css';

const toNumberValue = (value) => {
  if (value && typeof value === 'object' && '$numberDecimal' in value) {
    return Number(value.$numberDecimal);
  }
  return Number(value) || 0;
};

const formatPrice = (val) => {
  const num = toNumberValue(val);
  return `৳${num.toLocaleString('en-BD', { maximumFractionDigits: 0 })}`;
};

export default function AdminProductManagement({
  products = [],
  catalog = { brand: [], type: [], category: [], subcategory: [] },
  onAddProduct,
  onEditProduct,
  onDeleteProduct,
  loading = false,
  t = (key) => key,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedBrand, setSelectedBrand] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('');
  const [selectedType, setSelectedType] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [viewModalProduct, setViewModalProduct] = useState(null);

  const itemsPerPage = 10;

  // Resolve category name for a product
  const getCategoryTitle = (product) => {
    if (product.categories && product.categories.length > 0) {
      const firstCat = product.categories[0];
      if (typeof firstCat === 'object' && firstCat?.title) return firstCat.title;
      if (typeof firstCat === 'string') {
        const found = (catalog.category || []).find((c) => String(c._id) === String(firstCat));
        if (found) return found.title;
      }
    }
    if (product.category_id && typeof product.category_id === 'object' && product.category_id.title) {
      return product.category_id.title;
    }
    return 'Jewelry';
  };

  // Resolve type name for a product
  const getTypeTitle = (product) => {
    if (product.type_id) {
      if (typeof product.type_id === 'object' && product.type_id.title) return product.type_id.title;
      const found = (catalog.type || []).find((t) => String(t._id) === String(product.type_id));
      if (found) return found.title;
    }
    return 'Gold';
  };

  // Resolve brand name for a product
  const getBrandTitle = (product) => {
    if (product.brand_id) {
      if (typeof product.brand_id === 'object' && product.brand_id.title) return product.brand_id.title;
      const found = (catalog.brand || []).find((b) => String(b._id) === String(product.brand_id));
      if (found) return found.title;
    }
    return 'General';
  };

  // Main filter pipeline
  const filteredProducts = useMemo(() => {
    return products.filter((product) => {
      const title = (product.title || '').toLowerCase();
      const sub = (product.subtitle || '').toLowerCase();
      const cat = getCategoryTitle(product).toLowerCase();
      const typeStr = getTypeTitle(product).toLowerCase();
      const brandStr = getBrandTitle(product).toLowerCase();
      const seller = (product.user_id?.name || product.user_id?.email || '').toLowerCase();
      const query = searchQuery.trim().toLowerCase();

      // Exclude confirmed test products
      if (/^gold ring \d{10,}$/i.test(title) || /^test seller/i.test(seller) || seller.includes('@example.com')) {
        return false;
      }

      // Search matching
      if (query && !title.includes(query) && !sub.includes(query) && !cat.includes(query) && !typeStr.includes(query) && !brandStr.includes(query) && !seller.includes(query)) {
        return false;
      }

      // Dropdown: Category filter
      if (selectedCategory) {
        const hasCat = (product.categories || []).some((c) => String(c._id || c) === String(selectedCategory)) || String(product.category_id?._id || product.category_id) === String(selectedCategory);
        if (!hasCat) return false;
      }

      // Dropdown: Brand filter
      if (selectedBrand) {
        const brandId = String(product.brand_id?._id || product.brand_id || '');
        if (brandId !== String(selectedBrand)) return false;
      }

      // Dropdown: Type filter
      if (selectedType) {
        const typeId = String(product.type_id?._id || product.type_id || '');
        if (typeId !== String(selectedType)) return false;
      }

      // Dropdown: Status filter
      if (selectedStatus !== '') {
        if (String(product.status) !== String(selectedStatus)) return false;
      }

      return true;
    });
  }, [products, searchQuery, selectedCategory, selectedBrand, selectedType, selectedStatus, catalog]);

  // Pagination logic
  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / itemsPerPage));
  const currentPageSafe = Math.min(currentPage, totalPages);
  const startIndex = (currentPageSafe - 1) * itemsPerPage;
  const paginatedProducts = filteredProducts.slice(startIndex, startIndex + itemsPerPage);

  const handleResetFilters = () => {
    setSearchQuery('');
    setSelectedCategory('');
    setSelectedBrand('');
    setSelectedStatus('');
    setSelectedType('');
    setCurrentPage(1);
  };

  const getStatusBadge = (statusNum) => {
    const st = Number(statusNum);
    if (st === 1) return <span className="apm-status-badge apm-status-active">Active</span>;
    if (st === 3) return <span className="apm-status-badge apm-status-sold">🏷 Sold</span>;
    if (st === 0) return <span className="apm-status-badge apm-status-inactive">Inactive</span>;
    if (st === 2) return <span className="apm-status-badge apm-status-pending">Pending</span>;
    return <span className="apm-status-badge apm-status-active">Active</span>;
  };

  return (
    <div className="apm-container">
      {/* Header */}
      <div className="apm-header">
        <div className="apm-header-title">
          <h1>{t('Product Management')}</h1>
          <p>{t('Manage and organize all products in your store')}</p>
        </div>
      </div>

      {/* Filter Card */}
      <div className="apm-filter-card">
        {/* Row 1: Dropdown Filters & Search */}
        <div className="apm-filter-row">
          <div className="apm-search-wrap">
            <span className="apm-search-icon" aria-hidden="true">⌕</span>
            <input
              type="text"
              className="apm-search-input"
              placeholder={t('Search products...')}
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
            />
            {searchQuery && (
              <button
                type="button"
                className="apm-search-clear"
                onClick={() => setSearchQuery('')}
              >
                ×
              </button>
            )}
          </div>

          <select
            className="apm-select-filter"
            value={selectedCategory}
            onChange={(e) => {
              setSelectedCategory(e.target.value);
              setCurrentPage(1);
            }}
          >
            <option value="">{t('All Categories')}</option>
            {(catalog.category || []).map((cat) => (
              <option key={cat._id} value={cat._id}>{cat.title}</option>
            ))}
          </select>

          <select
            className="apm-select-filter"
            value={selectedBrand}
            onChange={(e) => {
              setSelectedBrand(e.target.value);
              setCurrentPage(1);
            }}
          >
            <option value="">{t('All Brands')}</option>
            {(catalog.brand || []).map((brand) => (
              <option key={brand._id} value={brand._id}>{brand.title}</option>
            ))}
          </select>

          <select
            className="apm-select-filter"
            value={selectedStatus}
            onChange={(e) => {
              setSelectedStatus(e.target.value);
              setCurrentPage(1);
            }}
          >
            <option value="">{t('All Status')}</option>
            <option value="1">{t('Active')}</option>
            <option value="3">{t('Sold')}</option>
            <option value="0">{t('Inactive')}</option>
            <option value="2">{t('Pending')}</option>
          </select>

          <select
            className="apm-select-filter"
            value={selectedType}
            onChange={(e) => {
              setSelectedType(e.target.value);
              setCurrentPage(1);
            }}
          >
            <option value="">{t('All Products')}</option>
            {(catalog.type || []).map((type) => (
              <option key={type._id} value={type._id}>{type.title}</option>
            ))}
          </select>

          <button
            type="button"
            className="apm-reset-btn"
            onClick={handleResetFilters}
          >
            {t('Reset')}
          </button>
        </div>
      </div>

      {/* Product Table */}
      <div className="apm-table-card">
        <div className="apm-table-responsive">
          <table className="apm-table">
            <thead>
              <tr>
                <th>{t('Product')}</th>
                <th>{t('Price')}</th>
                <th>{t('Seller')}</th>
                <th>{t('Status')}</th>
                <th>{t('Sold')}</th>
                <th style={{ textAlign: 'right' }}>{t('Actions')}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="apm-empty-state">
                    {t('Loading products...')}
                  </td>
                </tr>
              ) : paginatedProducts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="apm-empty-state">
                    {t('No products found matching your filters.')}
                  </td>
                </tr>
              ) : (
                paginatedProducts.map((product) => {
                  const categoryName = getCategoryTitle(product);
                  const typeName = getTypeTitle(product);
                  const coverUrl = product.cover_image ? getAssetUrl(product.cover_image) : '';
                  const numStatus = Number(product.status);
                  const soldVal = product.sold_count !== undefined ? product.sold_count : (product.soldCount !== undefined ? product.soldCount : (numStatus === 3 ? 1 : (product.sales || 0)));
                  const sellerName = product.user_id?.name || 'Seller';
                  const sellerEmail = product.user_id?.email || 'N/A';

                  return (
                    <tr key={product._id}>
                      {/* Product (Thumb + Title + Category•Type) */}
                      <td>
                        <div className="apm-product-cell">
                          {coverUrl ? (
                            <img
                              src={coverUrl}
                              alt={product.title || 'Product'}
                              className="apm-product-thumb"
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                                if (e.currentTarget.nextSibling) {
                                  e.currentTarget.nextSibling.style.display = 'flex';
                                }
                              }}
                            />
                          ) : null}
                          <div
                            className="apm-product-thumb-fallback"
                            style={{ display: coverUrl ? 'none' : 'flex' }}
                          >
                            💎
                          </div>
                          <div className="apm-product-meta">
                            <span className="apm-product-title">{product.title || 'Untitled Product'}</span>
                            <span className="apm-product-subtext">{categoryName} • {typeName}</span>
                          </div>
                        </div>
                      </td>

                      {/* Price */}
                      <td>
                        <span className="apm-price-val">{formatPrice(product.price)}</span>
                      </td>

                      {/* Seller (Name & Email) */}
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                          <span style={{ fontWeight: 600, color: '#f8fafc', fontSize: '13.5px' }}>
                            {sellerName}
                          </span>
                          <span style={{ fontSize: '12px', color: '#8b949e' }}>
                            {sellerEmail}
                          </span>
                        </div>
                      </td>

                      {/* Status */}
                      <td>{getStatusBadge(numStatus)}</td>

                      {/* Sold */}
                      <td>
                        <span className="apm-sold-count">{soldVal}</span>
                      </td>

                      {/* Actions */}
                      <td>
                        <div className="apm-actions-wrap" style={{ justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            className="apm-action-icon-btn"
                            title={t('View Details')}
                            onClick={() => setViewModalProduct(product)}
                          >
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                              <circle cx="12" cy="12" r="3" />
                            </svg>
                          </button>
                          <button
                            type="button"
                            className="apm-action-icon-btn delete-btn"
                            title={t('Delete')}
                            onClick={() => onDeleteProduct(product)}
                          >
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <polyline points="3 6 5 6 21 6" />
                              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                              <line x1="10" y1="11" x2="10" y2="17" />
                              <line x1="14" y1="11" x2="14" y2="17" />
                            </svg>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer & Pagination */}
        <div className="apm-pagination-bar">
          <div className="apm-showing-text">
            {filteredProducts.length > 0 ? (
              `${t('Showing')} ${startIndex + 1} ${t('to')} ${Math.min(startIndex + itemsPerPage, filteredProducts.length)} ${t('of')} ${filteredProducts.length} ${t('Products')}`
            ) : (
              `${t('Showing')} 0 ${t('to')} 0 ${t('of')} 0 ${t('Products')}`
            )}
          </div>

          {totalPages > 1 && (
            <div className="apm-pagination-controls">
              <button
                type="button"
                className="apm-page-btn"
                disabled={currentPageSafe <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              >
                ‹
              </button>

              {Array.from({ length: totalPages }, (_, i) => i + 1).map((pg) => {
                if (
                  pg === 1 ||
                  pg === totalPages ||
                  (pg >= currentPageSafe - 1 && pg <= currentPageSafe + 1)
                ) {
                  return (
                    <button
                      key={pg}
                      type="button"
                      className={`apm-page-btn ${pg === currentPageSafe ? 'active' : ''}`}
                      onClick={() => setCurrentPage(pg)}
                    >
                      {pg}
                    </button>
                  );
                }
                if (
                  (pg === 2 && currentPageSafe > 3) ||
                  (pg === totalPages - 1 && currentPageSafe < totalPages - 2)
                ) {
                  return <span key={pg} className="apm-ellipsis">...</span>;
                }
                return null;
              })}

              <button
                type="button"
                className="apm-page-btn"
                disabled={currentPageSafe >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              >
                ›
              </button>
            </div>
          )}
        </div>
      </div>

      {/* View Product Modal */}
      {viewModalProduct && (
        <div className="apm-modal-backdrop" onClick={() => setViewModalProduct(null)}>
          <div className="apm-modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="apm-modal-header">
              <h2>{t('Product Specifications')}</h2>
              <button
                type="button"
                className="apm-modal-close"
                onClick={() => setViewModalProduct(null)}
              >
                ×
              </button>
            </div>
            <div className="apm-modal-body">
              <div className="apm-modal-hero">
                {viewModalProduct.cover_image ? (
                  <img
                    src={getAssetUrl(viewModalProduct.cover_image)}
                    alt={viewModalProduct.title}
                    className="apm-modal-cover"
                  />
                ) : (
                  <div className="apm-modal-cover" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '32px' }}>
                    💎
                  </div>
                )}
                <div className="apm-modal-info">
                  <h3>{viewModalProduct.title || t('Untitled Product')}</h3>
                  <p>{getCategoryTitle(viewModalProduct)} • {getTypeTitle(viewModalProduct)} • {getBrandTitle(viewModalProduct)}</p>
                  <div className="apm-modal-price">{formatPrice(viewModalProduct.price)}</div>
                  <div style={{ marginTop: '4px' }}>
                    {getStatusBadge(viewModalProduct.status)}
                  </div>
                </div>
              </div>

              <div className="apm-modal-grid">
                <div className="apm-modal-field">
                  <small>{t('Seller / Listed By')}</small>
                  <strong>{viewModalProduct.user_id?.name || viewModalProduct.user_id?.email || t('System Seller')}</strong>
                </div>
                <div className="apm-modal-field">
                  <small>{t('Condition')}</small>
                  <strong>{viewModalProduct.condition || t('Good')}</strong>
                </div>
                <div className="apm-modal-field">
                  <small>{t('Brand')}</small>
                  <strong>{getBrandTitle(viewModalProduct)}</strong>
                </div>
                <div className="apm-modal-field">
                  <small>{t('Category')}</small>
                  <strong>{getCategoryTitle(viewModalProduct)}</strong>
                </div>
                <div className="apm-modal-field">
                  <small>{t('Product Type')}</small>
                  <strong>{getTypeTitle(viewModalProduct)}</strong>
                </div>
                <div className="apm-modal-field">
                  <small>{t('Posted Date')}</small>
                  <strong>{viewModalProduct.createdAt ? new Date(viewModalProduct.createdAt).toLocaleDateString() : 'N/A'}</strong>
                </div>
              </div>

              {viewModalProduct.description && (
                <div className="apm-modal-desc">
                  <small style={{ color: '#64748b', textTransform: 'uppercase', fontSize: '12px', letterSpacing: '0.5px' }}>{t('Description')}</small>
                  <p>{viewModalProduct.description}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
