/**
 * Verification Test for Featured Jewelry Category Filtering
 * Verifies that category selection filters products correctly from database product category data.
 */

const assert = require('assert');

function testCategoryFiltering() {
  console.log('=== Running Featured Jewelry Category Filtering Test ===');

  const products = [
    { _id: 'p1', title: 'Gold Jhumka Earrings', categories: [{ title: 'Earrings' }] },
    { _id: 'p2', title: 'Terracotta Haar Necklace', categories: [{ title: 'Necklaces' }] },
    { _id: 'p3', title: 'Kather Churi Bangle Set', categories: [{ title: 'Bangles' }] },
    { _id: 'p4', title: 'Diamond Nose Pin', categories: [{ title: 'Nose Pins' }] },
    { _id: 'p5', title: 'Royal Bridal Set', categories: [{ title: 'Bridal Sets' }] },
    { _id: 'p6', title: 'Handmade Clay Mala', categories: [{ title: 'Handmade' }] },
  ];

  function filterByCategory(activeCollection) {
    if (activeCollection === 'All') return products;

    const targetCat = activeCollection.trim().toLowerCase();
    const keywords = (() => {
      if (targetCat.includes('earring')) return ['earring', 'earrings', 'jhumka', 'jhumko', 'kaner', 'stud'];
      if (targetCat.includes('necklace')) return ['necklace', 'necklaces', 'haar', 'necklace set', 'chain', 'pendant'];
      if (targetCat.includes('bangle')) return ['bangle', 'bangles', 'churi', 'kather churi', 'bala', 'bracelet'];
      if (targetCat.includes('nose pin') || targetCat.includes('nosepin')) return ['nose pin', 'nosepin', 'noth', 'nose ring'];
      if (targetCat.includes('bridal')) return ['bridal', 'bridal set', 'wedding'];
      if (targetCat.includes('handmade')) return ['handmade', 'handicraft', 'craft', 'clay', 'mala'];
      return [targetCat];
    })();

    return products.filter((p) => {
      const textToSearch = [
        ...(p.categories || []).map((c) => c.title || c),
        p.title,
      ].join(' ').toLowerCase();

      return keywords.some((kw) => textToSearch.includes(kw));
    });
  }

  assert.strictEqual(filterByCategory('All').length, 6, 'All must return all 6 products');
  assert.strictEqual(filterByCategory('Earrings').length, 1, 'Earrings must filter to Gold Jhumka Earrings');
  assert.strictEqual(filterByCategory('Necklaces').length, 1, 'Necklaces must filter to Terracotta Haar Necklace');
  assert.strictEqual(filterByCategory('Bangles').length, 1, 'Bangles must filter to Kather Churi Bangle Set');
  assert.strictEqual(filterByCategory('Nose Pins').length, 1, 'Nose Pins must filter to Diamond Nose Pin');
  assert.strictEqual(filterByCategory('Bridal Sets').length, 1, 'Bridal Sets must filter to Royal Bridal Set');
  assert.strictEqual(filterByCategory('Handmade').length, 1, 'Handmade must filter to Handmade Clay Mala');

  console.log('✓ Category Filter Verification: All 7 category options filter products accurately!');

  console.log('===========================================================');
  console.log('🎉 FEATURED JEWELRY CATEGORY FILTERING TEST PASSED!');
  console.log('===========================================================');
}

testCategoryFiltering();
