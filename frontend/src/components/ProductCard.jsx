import { Link, useLocation } from 'react-router-dom';
import {
  getProductDisplayFields,
  PRODUCT_IMAGE_PLACEHOLDER,
} from '../utils/productMapper';
import './ProductCard.css';

function ProductCard({
  product,
  compact = false,
  showCondition = false,
  onEdit,
  onDelete,
  onFavorite,
  isFavorite = false,
  favoriteDisabled = false,
}) {
  const location = useLocation();
  const display = getProductDisplayFields(product);
  const detailPath = display.id ? `/products/${display.id}` : '#';

  return (
    <article className={`product-card${compact ? ' product-card--compact' : ''}${display.isAvailable ? '' : ' product-card--unavailable'}`}>
      <Link className="product-card__image-link" to={detailPath} state={{ from: `${location.pathname}${location.search}` }} aria-label={`View ${display.title}`}>
        <img
          className="product-card__image"
          src={display.coverImage}
          alt={display.title}
          onError={(event) => { event.currentTarget.src = PRODUCT_IMAGE_PLACEHOLDER; }}
        />
        {display.hasDiscount ? <span className="product-card__sale">Sale</span> : null}
        <span className={`product-card__availability${display.isAvailable ? ' is-available' : display.availabilityLabel === 'Sold' ? ' is-sold' : ''}`}>
          {display.availabilityLabel}
        </span>
      </Link>

      <div className="product-card__body">
        <div className="product-card__categories" aria-label="Categories">
          {display.categories.length
            ? display.categories.slice(0, compact ? 1 : 3).map((category, index) => <span key={`${category}-${index}`}>{category}</span>)
            : <span>Uncategorized</span>}
        </div>
        <Link className="product-card__title" to={detailPath} state={{ from: `${location.pathname}${location.search}` }}>{display.title}</Link>
        {display.subtitle ? <p className="product-card__subtitle">{display.subtitle}</p> : null}
        {showCondition ? <span className="product-card__condition">{display.condition}</span> : null}
        <div className="product-card__footer">
          <div className="product-card__price">
            <strong>{display.formattedEffectivePrice}</strong>
            {display.hasDiscount ? <del>{display.formattedOriginalPrice}</del> : null}
          </div>
          {(onEdit || onDelete || onFavorite) ? (
            <div className="product-card__actions">
              {onFavorite ? (
                <button
                  type="button"
                  className={`product-card__favorite${isFavorite ? ' is-favorite' : ''}`}
                  onClick={() => onFavorite(product)}
                  disabled={favoriteDisabled}
                  aria-label={`${isFavorite ? 'Remove' : 'Add'} ${display.title} ${isFavorite ? 'from' : 'to'} wishlist`}
                  aria-pressed={isFavorite}
                  title={isFavorite ? 'Remove from wishlist' : 'Add to wishlist'}
                >
                  <span aria-hidden="true">{isFavorite ? '♥' : '♡'}</span>
                </button>
              ) : null}
              {onEdit ? <button type="button" onClick={() => onEdit(product)} aria-label={`Edit ${display.title}`}>✎</button> : null}
              {onDelete ? <button type="button" onClick={() => onDelete(product)} aria-label={`Delete ${display.title}`}>🗑</button> : null}
            </div>
          ) : null}
        </div>
      </div>
    </article>
  );
}

export default ProductCard;