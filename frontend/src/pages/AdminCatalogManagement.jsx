import React, { useState, useMemo } from 'react';
import { getAssetUrl } from '../api/client';
import { resolveIcon } from '../utils/iconMap';
import './AdminCatalogManagement.css';

const catalogConfigs = {
  brand: {
    title: 'Brand Management',
    subtitle: 'Maintain jewelry brands that feed the catalog structure.',
    actionLabel: 'Add Brand',
    dropdownLabel: 'All Brands',
    dropdownKey: 'brand',
    pluralLabel: 'brands',
    hasIcon: true,
  },
  type: {
    title: 'Type Management',
    subtitle: 'Organize jewelry by product type under each brand.',
    actionLabel: 'Add Type',
    dropdownLabel: 'All Types',
    dropdownKey: 'type',
    pluralLabel: 'types',
    hasIcon: true,
  },
  category: {
    title: 'Category Management',
    subtitle: 'Group products by jewelry family and merchandising style.',
    actionLabel: 'Add Category',
    dropdownLabel: 'All Categories',
    dropdownKey: 'category',
    pluralLabel: 'categories',
    hasIcon: true,
  },
  subcategory: {
    title: 'Subcategory Management',
    subtitle: 'Fine-tune collections for higher conversion and cleaner browsing.',
    actionLabel: 'Add Subcategory',
    dropdownLabel: 'All Subcategories',
    dropdownKey: 'subcategory',
    pluralLabel: 'subcategories',
    hasIcon: true,
  },
  variant: {
    title: 'Variant Management',
    subtitle: 'Track variants by metal, stone, and design style.',
    actionLabel: 'Add Variant',
    dropdownLabel: 'All Variants',
    dropdownKey: 'variant',
    pluralLabel: 'variants',
    hasIcon: false,
  },
  variant_option: {
    title: 'Variant Option Management',
    subtitle: 'Keep jewelry options organized by size, carat, metal, and finish.',
    actionLabel: 'Add Option',
    dropdownLabel: 'All Variant Options',
    dropdownKey: 'variant_option',
    pluralLabel: 'variant options',
    hasIcon: false,
    hasValueCol: true,
  },
};

const isItemActive = (status) => {
  if (status === true || status === 1 || status === '1') return true;
  if (typeof status === 'string' && status.toLowerCase() === 'active') return true;
  return false;
};

export default function AdminCatalogManagement({
  section = 'brand',
  items = [],
  catalog = { brand: [], type: [], category: [], subcategory: [], variant: [], variant_option: [] },
  onAdd,
  onEdit,
  onDelete,
  loading = false,
  t = (key) => key,
}) {
  const config = catalogConfigs[section] || catalogConfigs.brand;

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDropdownFilter, setSelectedDropdownFilter] = useState('');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  const itemsPerPage = 10;

  // Options for page-specific dropdown
  const dropdownOptions = useMemo(() => {
    const list = catalog[config.dropdownKey] || items || [];
    return list.map((opt) => ({
      id: String(opt._id || opt.id || opt.value || opt.title),
      title: opt.title || opt.name || opt.label || String(opt),
    }));
  }, [catalog, items, config]);

  // Main filter pipeline
  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      const title = (item.title || item.name || '').toLowerCase();
      const slug = (item.slug || '').toLowerCase();
      const valueStr = (item.value || '').toLowerCase();
      const query = searchQuery.trim().toLowerCase();

      // 1. Search filter
      if (query && !title.includes(query) && !slug.includes(query) && !valueStr.includes(query)) {
        return false;
      }

      // 2. Dropdown filter
      if (selectedDropdownFilter) {
        const itemId = String(item._id || item.id || '');
        const itemTitle = (item.title || item.name || '').toLowerCase();
        const filterStr = selectedDropdownFilter.toLowerCase();

        // match by ID or title
        if (itemId !== selectedDropdownFilter && !itemTitle.includes(filterStr)) {
          return false;
        }
      }

      // 3. Status filter
      const activeState = isItemActive(item.status);
      if (selectedStatusFilter === 'active' && !activeState) return false;
      if (selectedStatusFilter === 'inactive' && activeState) return false;

      return true;
    });
  }, [items, searchQuery, selectedDropdownFilter, selectedStatusFilter]);

  // Pagination logic
  const totalPages = Math.max(1, Math.ceil(filteredItems.length / itemsPerPage));
  const currentPageSafe = Math.min(currentPage, totalPages);
  const startIndex = (currentPageSafe - 1) * itemsPerPage;
  const paginatedItems = filteredItems.slice(startIndex, startIndex + itemsPerPage);

  const renderIcon = (item) => {
    const iconVal = item.icon || item.Icon || item.title;
    if (typeof iconVal === 'string' && (iconVal.startsWith('http') || iconVal.includes('/uploads/'))) {
      return <img src={getAssetUrl(iconVal)} alt={item.title} className="acm-icon-img" />;
    }
    const resolved = resolveIcon(iconVal || item.title || 'catalog-icon');
    return <span>{resolved}</span>;
  };

  return (
    <div className="acm-container">
      {/* Header */}
      <div className="acm-header">
        <div className="acm-header-title">
          <h1>{t(config.title) || config.title}</h1>
          <p>{t(config.subtitle) || config.subtitle}</p>
        </div>
        <button
          type="button"
          className="acm-add-btn"
          onClick={onAdd}
        >
          <span>+</span> {t(config.actionLabel) || config.actionLabel}
        </button>
      </div>

      {/* Control Row: Search Bar, Page-Specific Dropdown & Status Dropdown in One Row */}
      <div className="acm-control-row">
        <div className="acm-search-controls">
          <div className="acm-search-wrap">
            <span className="acm-search-icon" aria-hidden="true">⌕</span>
            <input
              type="text"
              className="acm-search-input"
              placeholder={`${t('Search')} ${t(config.pluralLabel)}...`}
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
            />
            {searchQuery && (
              <button
                type="button"
                className="acm-search-clear"
                onClick={() => setSearchQuery('')}
              >
                ×
              </button>
            )}
          </div>

          <select
            className="acm-select-dropdown"
            value={selectedDropdownFilter}
            onChange={(e) => {
              setSelectedDropdownFilter(e.target.value);
              setCurrentPage(1);
            }}
          >
            <option value="">{t(config.dropdownLabel) || config.dropdownLabel}</option>
            {dropdownOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.title}
              </option>
            ))}
          </select>

          <select
            className="acm-select-dropdown"
            value={selectedStatusFilter}
            onChange={(e) => {
              setSelectedStatusFilter(e.target.value);
              setCurrentPage(1);
            }}
          >
            <option value="">{t('All Status') || 'All Status'}</option>
            <option value="active">{t('Active') || 'Active'}</option>
            <option value="inactive">{t('Inactive') || 'Inactive'}</option>
          </select>
        </div>
      </div>

      {/* Catalog Table */}
      <div className="acm-table-card">
        <div className="acm-table-responsive">
          <table className="acm-table">
            <thead>
              <tr>
                {config.hasIcon && <th>{t('Icon')}</th>}
                <th>{t('Title')}</th>
                <th>{t('Slug')}</th>
                {config.hasValueCol && <th>{t('Value')}</th>}
                <th>{t('Status')}</th>
                <th style={{ textAlign: 'right' }}>{t('Actions')}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="acm-empty-state">
                    {t('LoadingData') || 'Loading'} {t(config.pluralLabel)}...
                  </td>
                </tr>
              ) : paginatedItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="acm-empty-state">
                    No {config.pluralLabel} found matching your filters.
                  </td>
                </tr>
              ) : (
                paginatedItems.map((item) => {
                  const itemId = item._id || item.id;
                  const active = isItemActive(item.status);
                  const title = item.title || item.name || 'Untitled';
                  const slug = item.slug || title.toLowerCase().replace(/\s+/g, '-');

                  return (
                    <tr key={itemId || `${title}-${slug}`}>
                      {/* Icon (if applicable) */}
                      {config.hasIcon && (
                        <td>
                          <div className="acm-icon-box">
                            {renderIcon(item)}
                          </div>
                        </td>
                      )}

                      {/* Title */}
                      <td>
                        <span className="acm-item-title">{title}</span>
                      </td>

                      {/* Slug */}
                      <td>
                        <span className="acm-item-slug">{slug}</span>
                      </td>

                      {/* Value (for variant option) */}
                      {config.hasValueCol && (
                        <td>
                          <span className="acm-item-val">{item.value || 'N/A'}</span>
                        </td>
                      )}

                      {/* Status */}
                      <td>
                        {active ? (
                          <span className="acm-status-badge acm-status-active">
                            <span className="acm-dot-indicator acm-dot-active" />
                            {t('Active')}
                          </span>
                        ) : (
                          <span className="acm-status-badge acm-status-inactive">
                            <span className="acm-dot-indicator acm-dot-inactive" />
                            {t('Inactive')}
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      <td>
                        <div className="acm-actions-wrap">
                          <button
                            type="button"
                            className="acm-btn-edit"
                            onClick={() => onEdit(itemId)}
                          >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                            </svg>
                            {t('Edit')}
                          </button>
                          <button
                            type="button"
                            className="acm-btn-delete"
                            onClick={() => onDelete(itemId)}
                          >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <polyline points="3 6 5 6 21 6" />
                              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                            </svg>
                            {t('Delete')}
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

        {/* 3. Footer & Pagination */}
        <div className="acm-pagination-bar">
          <div className="acm-showing-text">
            {filteredItems.length > 0 ? (
              `${t('Showing')} ${startIndex + 1} ${t('to')} ${Math.min(startIndex + itemsPerPage, filteredItems.length)} ${t('of')} ${filteredItems.length} ${t(config.pluralLabel)}`
            ) : (
              `${t('Showing')} 0 ${t('to')} 0 ${t('of')} 0 ${t(config.pluralLabel)}`
            )}
          </div>

          <div className="acm-pagination-controls">
            <button
              type="button"
              className="acm-page-btn"
              disabled={currentPageSafe <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            >
              {t('Previous')}
            </button>

            {Array.from({ length: totalPages }, (_, i) => i + 1).map((pg) => (
              <button
                key={pg}
                type="button"
                className={`acm-page-btn ${pg === currentPageSafe ? 'active' : ''}`}
                onClick={() => setCurrentPage(pg)}
              >
                {pg}
              </button>
            ))}

            <button
              type="button"
              className="acm-page-btn"
              disabled={currentPageSafe >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            >
              {t('Next')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
