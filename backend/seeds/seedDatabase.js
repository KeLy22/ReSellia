const mongoose = require('mongoose');
const dotenv = require('dotenv');

dotenv.config();

// Import models
const Brand = require('../models/Brand');
const Type = require('../models/Type');
const Category = require('../models/Category');
const Subcategory = require('../models/Subcategory');
const Variant = require('../models/Variant');
const VariantOption = require('../models/VariantOption');

const upsertBySlug = (Model, items) => Promise.all(
  items.map((item) => Model.findOneAndUpdate(
    { slug: item.slug },
    { $set: item },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
  ))
);

async function seedDatabase() {
  try {
    // Connect to MongoDB
    await mongoose.connect(process.env.MONGO_URI, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    });
    console.log('Connected to MongoDB');

    // Upsert by unique slug so existing IDs and all relationships remain intact.
    const brands = await upsertBySlug(Brand, [
      { title: 'Aarong', slug: 'aarong', icon: 'aarong-icon', status: 1 },
      { title: 'Yellow', slug: 'yellow', icon: 'yellow-icon', status: 1 },
      { title: 'Kay Kraft', slug: 'kay-kraft', icon: 'kay-kraft-icon', status: 1 },
      { title: 'Artisan', slug: 'artisan', icon: 'artisan-icon', status: 1 },
      { title: 'Ecstasy', slug: 'ecstasy', icon: 'ecstasy-icon', status: 1 },
      { title: 'Sailor', slug: 'sailor', icon: 'sailor-icon', status: 1 },
      { title: 'Lubnan', slug: 'lubnan', icon: 'lubnan-icon', status: 1 },
      { title: 'Shajgoj', slug: 'shajgoj', icon: 'shajgoj-icon', status: 1 },
    ]);
    console.log(`✓ Added ${brands.length} brands`);

    // Seed Types for the admin dashboard catalog.
    const types = await upsertBySlug(Type, [
      { title: 'Necklace', slug: 'necklace', icon: 'necklace-icon', status: 1, brand_id: brands[0]._id },
      { title: 'Earrings', slug: 'earrings', icon: 'earrings-icon', status: 1, brand_id: brands[0]._id },
      { title: 'Bracelet', slug: 'bracelet', icon: 'bracelet-icon', status: 1, brand_id: brands[0]._id },
      { title: 'Bangle', slug: 'bangle', icon: 'bangle-icon', status: 1, brand_id: brands[0]._id },
      { title: 'Ring', slug: 'ring', icon: 'ring-icon', status: 1, brand_id: brands[0]._id },
      { title: 'Pendant', slug: 'pendant', icon: 'pendant-icon', status: 1, brand_id: brands[0]._id },
      { title: 'Anklet', slug: 'anklet', icon: 'anklet-icon', status: 1, brand_id: brands[0]._id },
      { title: 'Brooch', slug: 'brooch', icon: 'brooch-icon', status: 1, brand_id: brands[0]._id },
      { title: 'Chain', slug: 'chain', icon: 'chain-icon', status: 1, brand_id: brands[0]._id },
      { title: 'Jewelry Set', slug: 'jewelry-set', icon: 'jewelry-set-icon', status: 1, brand_id: brands[0]._id },
    ]);
    console.log(`✓ Added ${types.length} types`);

    // Each type needs its own category because product hierarchy validation
    // requires category.type_id to match the selected product type.
    const categories = await upsertBySlug(Category, [
      { title: 'Necklace Jewelry', slug: 'necklace-jewelry', icon: 'necklace-icon', status: 1, type_id: types[0]._id },
      { title: 'Earrings Jewelry', slug: 'earrings-jewelry', icon: 'earrings-icon', status: 1, type_id: types[1]._id },
      { title: 'Bracelet Jewelry', slug: 'bracelet-jewelry', icon: 'bracelet-icon', status: 1, type_id: types[2]._id },
      { title: 'Bangle Jewelry', slug: 'bangle-jewelry', icon: 'bangle-icon', status: 1, type_id: types[3]._id },
      { title: 'Ring Jewelry', slug: 'ring-jewelry', icon: 'ring-icon', status: 1, type_id: types[4]._id },
      { title: 'Pendant Jewelry', slug: 'pendant-jewelry', icon: 'pendant-icon', status: 1, type_id: types[5]._id },
      { title: 'Anklet Jewelry', slug: 'anklet-jewelry', icon: 'anklet-icon', status: 1, type_id: types[6]._id },
      { title: 'Brooch Jewelry', slug: 'brooch-jewelry', icon: 'brooch-icon', status: 1, type_id: types[7]._id },
      { title: 'Chain Jewelry', slug: 'chain-jewelry', icon: 'chain-icon', status: 1, type_id: types[8]._id },
      { title: 'Jewelry Sets', slug: 'jewelry-sets', icon: 'jewelry-set-icon', status: 1, type_id: types[9]._id },
    ]);
    console.log(`✓ Added ${categories.length} categories`);

    // Seed Subcategories for the admin dashboard catalog.
    const subcategories = await upsertBySlug(Subcategory, [
      { title: 'Choker', slug: 'choker', icon: 'choker-icon', status: 1, category_id: categories[0]._id },
      { title: 'Pendant Necklace', slug: 'pendant-necklace', icon: 'pendant-necklace-icon', status: 1, category_id: categories[0]._id },
      { title: 'Layered Necklace', slug: 'layered-necklace', icon: 'layered-necklace-icon', status: 1, category_id: categories[0]._id },
      { title: 'Statement Necklace', slug: 'statement-necklace', icon: 'statement-necklace-icon', status: 1, category_id: categories[0]._id },
      { title: 'Pearl Necklace', slug: 'pearl-necklace', icon: 'pearl-necklace-icon', status: 1, category_id: categories[0]._id },
      { title: 'Stud Earrings', slug: 'stud-earrings', icon: 'stud-earrings-icon', status: 1, category_id: categories[1]._id },
      { title: 'Hoop Earrings', slug: 'hoop-earrings', icon: 'hoop-earrings-icon', status: 1, category_id: categories[1]._id },
      { title: 'Drop Earrings', slug: 'drop-earrings', icon: 'drop-earrings-icon', status: 1, category_id: categories[1]._id },
      { title: 'Dangle Earrings', slug: 'dangle-earrings', icon: 'dangle-earrings-icon', status: 1, category_id: categories[1]._id },
      { title: 'Jhumka', slug: 'jhumka', icon: 'jhumka-icon', status: 1, category_id: categories[1]._id },
      { title: 'Engagement Ring', slug: 'engagement-ring', icon: 'engagement-ring-icon', status: 1, category_id: categories[4]._id },
      { title: 'Wedding Ring', slug: 'wedding-ring', icon: 'wedding-ring-icon', status: 1, category_id: categories[4]._id },
      { title: 'Statement Ring', slug: 'statement-ring', icon: 'statement-ring-icon', status: 1, category_id: categories[4]._id },
      { title: 'Cocktail Ring', slug: 'cocktail-ring', icon: 'cocktail-ring-icon', status: 1, category_id: categories[4]._id },
      { title: 'Adjustable Ring', slug: 'adjustable-ring', icon: 'adjustable-ring-icon', status: 1, category_id: categories[4]._id },
      { title: 'Chain Bracelet', slug: 'chain-bracelet', icon: 'chain-bracelet-icon', status: 1, category_id: categories[2]._id },
      { title: 'Charm Bracelet', slug: 'charm-bracelet', icon: 'charm-bracelet-icon', status: 1, category_id: categories[2]._id },
      { title: 'Cuff Bracelet', slug: 'cuff-bracelet', icon: 'cuff-bracelet-icon', status: 1, category_id: categories[2]._id },
      { title: 'Beaded Bracelet', slug: 'beaded-bracelet', icon: 'beaded-bracelet-icon', status: 1, category_id: categories[2]._id },
      { title: 'Tennis Bracelet', slug: 'tennis-bracelet', icon: 'tennis-bracelet-icon', status: 1, category_id: categories[2]._id },
      { title: 'Traditional Bangle', slug: 'traditional-bangle', icon: 'traditional-bangle-icon', status: 1, category_id: categories[3]._id },
      { title: 'Stone Bangle', slug: 'stone-bangle', icon: 'stone-bangle-icon', status: 1, category_id: categories[3]._id },
      { title: 'Adjustable Bangle', slug: 'adjustable-bangle', icon: 'adjustable-bangle-icon', status: 1, category_id: categories[3]._id },
      { title: 'Gold Bangle', slug: 'gold-bangle', icon: 'gold-bangle-icon', status: 1, category_id: categories[3]._id },
      { title: 'Silver Bangle', slug: 'silver-bangle', icon: 'silver-bangle-icon', status: 1, category_id: categories[3]._id },
      { title: 'Chain Anklet', slug: 'chain-anklet', icon: 'chain-anklet-icon', status: 1, category_id: categories[6]._id },
      { title: 'Beaded Anklet', slug: 'beaded-anklet', icon: 'beaded-anklet-icon', status: 1, category_id: categories[6]._id },
      { title: 'Charm Anklet', slug: 'charm-anklet', icon: 'charm-anklet-icon', status: 1, category_id: categories[6]._id },
      { title: 'Traditional Anklet', slug: 'traditional-anklet', icon: 'traditional-anklet-icon', status: 1, category_id: categories[6]._id },
      { title: 'Heart Pendant', slug: 'heart-pendant', icon: 'heart-pendant-icon', status: 1, category_id: categories[5]._id },
      { title: 'Letter Pendant', slug: 'letter-pendant', icon: 'letter-pendant-icon', status: 1, category_id: categories[5]._id },
      { title: 'Gemstone Pendant', slug: 'gemstone-pendant', icon: 'gemstone-pendant-icon', status: 1, category_id: categories[5]._id },
      { title: 'Religious Pendant', slug: 'religious-pendant', icon: 'religious-pendant-icon', status: 1, category_id: categories[5]._id },
      { title: 'Minimal Pendant', slug: 'minimal-pendant', icon: 'minimal-pendant-icon', status: 1, category_id: categories[5]._id },
      { title: 'Bridal Jewelry Set', slug: 'bridal-jewelry-set', icon: 'bridal-jewelry-set-icon', status: 1, category_id: categories[9]._id },
      { title: 'Necklace Set', slug: 'necklace-set', icon: 'necklace-set-icon', status: 1, category_id: categories[9]._id },
      { title: 'Earring Set', slug: 'earring-set', icon: 'earring-set-icon', status: 1, category_id: categories[9]._id },
      { title: 'Matching Jewelry Set', slug: 'matching-jewelry-set', icon: 'matching-jewelry-set-icon', status: 1, category_id: categories[9]._id },
      { title: 'Floral Brooch', slug: 'floral-brooch', icon: 'floral-brooch-icon', status: 1, category_id: categories[7]._id },
      { title: 'Vintage Brooch', slug: 'vintage-brooch', icon: 'vintage-brooch-icon', status: 1, category_id: categories[7]._id },
      { title: 'Decorative Brooch', slug: 'decorative-brooch', icon: 'decorative-brooch-icon', status: 1, category_id: categories[7]._id },
    ]);
    console.log(`✓ Added ${subcategories.length} subcategories`);

    // Seed Variants for the admin dashboard catalog.
    const variants = await upsertBySlug(Variant, [
      { title: 'Material', slug: 'material', status: 1, type_id: types[0]._id, category_id: categories[0]._id, subcategory_id: subcategories[0]._id },
      { title: 'Color', slug: 'color', status: 1, type_id: types[1]._id, category_id: categories[1]._id, subcategory_id: subcategories[5]._id },
      { title: 'Size', slug: 'size', status: 1, type_id: types[2]._id, category_id: categories[2]._id, subcategory_id: subcategories[15]._id },
      { title: 'Stone Type', slug: 'stone-type', status: 1, type_id: types[3]._id, category_id: categories[3]._id, subcategory_id: subcategories[20]._id },
      { title: 'Style', slug: 'style', status: 1, type_id: types[4]._id, category_id: categories[4]._id, subcategory_id: subcategories[10]._id },
    ]);
    console.log(`✓ Added ${variants.length} variants`);

    // Seed Variant Options for the Material variant.
    const variantOptions = await upsertBySlug(VariantOption, [
      { title: 'Stainless Steel', value: 'Stainless Steel', slug: 'stainless-steel', status: 1, variant_id: variants[0]._id },
      { title: 'Brass', value: 'Brass', slug: 'brass', status: 1, variant_id: variants[0]._id },
      { title: 'Alloy', value: 'Alloy', slug: 'alloy', status: 1, variant_id: variants[0]._id },
      { title: 'Gold Plated', value: 'Gold Plated', slug: 'gold-plated', status: 1, variant_id: variants[0]._id },
      { title: 'Silver Plated', value: 'Silver Plated', slug: 'silver-plated', status: 1, variant_id: variants[0]._id },
    ]);
    console.log(`✓ Added ${variantOptions.length} variant options`);

    // Product data now comes from live CRUD via /api/products routes. Create, List,
    // Detail, Update, and Delete are implemented and verified, so hardcoded demo
    // products are no longer needed and would conflict with real Product data.

    console.log('\n✅ Database seeding completed successfully!');
    process.exit(0);
  } catch (error) {
    console.error('❌ Error seeding database:', error);
    process.exit(1);
  }
}

// Run seeding
seedDatabase();
