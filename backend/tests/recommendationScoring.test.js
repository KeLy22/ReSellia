const assert = require('assert');
const { rankRecommendations } = require('../utils/recommendationScoring');

const testPersonalizedRankingAndAvailability = () => {
  const products = [
    { _id: 'related', status: 1, categories: [{ _id: 'rings' }], type_id: 'jewelry', createdAt: '2025-01-01' },
    { _id: 'popular', status: 1, categories: [{ _id: 'necklaces' }], type_id: 'jewelry', createdAt: '2025-02-01' },
    { _id: 'inactive', status: 0, categories: [{ _id: 'rings' }], type_id: 'jewelry' },
    { _id: 'sold', status: 3, categories: [{ _id: 'rings' }], type_id: 'jewelry' },
    { _id: 'already-viewed', status: 1, categories: [{ _id: 'rings' }], type_id: 'jewelry' },
  ];

  const ranked = rankRecommendations({
    products,
    categoryScores: new Map([['rings', 10]]),
    typeScores: new Map([['jewelry', 2]]),
    salesScores: new Map([['popular', 1000]]),
    excludedProductIds: new Set(['already-viewed']),
    limit: 12,
  });

  assert.deepStrictEqual(ranked.map((product) => product._id), ['related', 'popular']);
};

const testPopularFallback = () => {
  const ranked = rankRecommendations({
    products: [
      { _id: 'newer', status: 1, createdAt: '2025-03-01' },
      { _id: 'best-seller', status: 1, createdAt: '2024-01-01' },
      { _id: 'inactive-best-seller', status: 2 },
    ],
    salesScores: new Map([['best-seller', 20], ['inactive-best-seller', 200]]),
  });

  assert.deepStrictEqual(ranked.map((product) => product._id), ['best-seller', 'newer']);
};

try {
  testPersonalizedRankingAndAvailability();
  testPopularFallback();
  console.log('Recommendation scoring tests passed.');
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
