const idOf = (value) => String(value?._id || value || '');

const rankRecommendations = ({
  products,
  categoryScores = new Map(),
  typeScores = new Map(),
  salesScores = new Map(),
  excludedProductIds = new Set(),
  limit = 12,
}) => products
  .filter((product) => Number(product.status) === 1 && !excludedProductIds.has(idOf(product._id)))
  .map((product) => {
    const categoryScore = (product.categories || []).reduce(
      (sum, category) => sum + (categoryScores.get(idOf(category)) || 0),
      0
    );
    const typeScore = typeScores.get(idOf(product.type_id)) || 0;
    const sales = salesScores.get(idOf(product._id)) || 0;
    return {
      product,
      score: categoryScore + typeScore + Math.log1p(sales) * 0.25,
      sales,
      createdAt: new Date(product.createdAt || 0).getTime(),
    };
  })
  .sort((left, right) => (
    right.score - left.score
    || right.sales - left.sales
    || right.createdAt - left.createdAt
    || idOf(left.product._id).localeCompare(idOf(right.product._id))
  ))
  .slice(0, limit)
  .map(({ product }) => product);

module.exports = { rankRecommendations };
