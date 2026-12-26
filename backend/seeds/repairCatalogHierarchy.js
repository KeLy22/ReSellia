const mongoose = require('mongoose');
const dotenv = require('dotenv');

dotenv.config();

const Type = require('../models/Type');
const Category = require('../models/Category');
const Subcategory = require('../models/Subcategory');
const Variant = require('../models/Variant');
const VariantOption = require('../models/VariantOption');

const hierarchy = [
  { typeSlug: 'necklace', title: 'Necklace Jewelry', slug: 'necklace-jewelry', subcategories: ['choker', 'pendant-necklace', 'layered-necklace', 'statement-necklace', 'pearl-necklace'] },
  { typeSlug: 'earrings', title: 'Earrings Jewelry', slug: 'earrings-jewelry', subcategories: ['stud-earrings', 'hoop-earrings', 'drop-earrings', 'dangle-earrings', 'jhumka'] },
  { typeSlug: 'bracelet', title: 'Bracelet Jewelry', slug: 'bracelet-jewelry', subcategories: ['chain-bracelet', 'charm-bracelet', 'cuff-bracelet', 'beaded-bracelet', 'tennis-bracelet'] },
  { typeSlug: 'bangle', title: 'Bangle Jewelry', slug: 'bangle-jewelry', subcategories: ['traditional-bangle', 'stone-bangle', 'adjustable-bangle', 'gold-bangle', 'silver-bangle'] },
  { typeSlug: 'ring', title: 'Ring Jewelry', slug: 'ring-jewelry', subcategories: ['engagement-ring', 'wedding-ring', 'statement-ring', 'cocktail-ring', 'adjustable-ring'] },
  { typeSlug: 'pendant', title: 'Pendant Jewelry', slug: 'pendant-jewelry', subcategories: ['heart-pendant', 'letter-pendant', 'gemstone-pendant', 'religious-pendant', 'minimal-pendant'] },
  { typeSlug: 'anklet', title: 'Anklet Jewelry', slug: 'anklet-jewelry', subcategories: ['chain-anklet', 'beaded-anklet', 'charm-anklet', 'traditional-anklet'] },
  { typeSlug: 'brooch', title: 'Brooch Jewelry', slug: 'brooch-jewelry', subcategories: ['floral-brooch', 'vintage-brooch', 'decorative-brooch'] },
  { typeSlug: 'chain', title: 'Chain Jewelry', slug: 'chain-jewelry', subcategories: [] },
  { typeSlug: 'jewelry-set', title: 'Jewelry Sets', slug: 'jewelry-sets', subcategories: ['bridal-jewelry-set', 'necklace-set', 'earring-set', 'matching-jewelry-set'] },
];

const variantDefinitions = [
  { title: 'Material', slug: 'material', options: ['Gold', 'Silver', 'Stainless Steel', 'Brass', 'Alloy', 'Gold Plated', 'Silver Plated'] },
  { title: 'Color', slug: 'color', options: ['Gold', 'Silver', 'Rose Gold', 'Black', 'White', 'Multicolor'] },
  { title: 'Size', slug: 'size', options: ['Small', 'Medium', 'Large', 'Adjustable', 'Free Size'] },
  { title: 'Stone Type', slug: 'stone-type', options: ['Diamond', 'Pearl', 'Crystal', 'Cubic Zirconia', 'Gemstone', 'No Stone'] },
  { title: 'Style', slug: 'style', options: ['Classic', 'Minimal', 'Traditional', 'Modern', 'Vintage', 'Statement'] },
];

const slugify = (value) => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

async function repairCatalogHierarchy() {
  await mongoose.connect(process.env.MONGO_URI);

  const categoriesByType = new Map();
  for (const definition of hierarchy) {
    const type = await Type.findOne({ slug: definition.typeSlug });
    if (!type) continue;

    let category = await Category.findOne({ type_id: type._id });
    if (!category) {
      category = await Category.findOne({ slug: definition.slug });
    }

    if (category) {
      category.title = definition.title;
      category.slug = definition.slug;
      category.icon = `${definition.typeSlug}-icon`;
      category.status = '1';
      category.type_id = type._id;
      await category.save();
    } else {
      category = await Category.create({
        title: definition.title,
        slug: definition.slug,
        icon: `${definition.typeSlug}-icon`,
        status: '1',
        type_id: type._id,
      });
    }

    categoriesByType.set(String(type._id), category);
    await Subcategory.updateMany(
      { slug: { $in: definition.subcategories } },
      { $set: { category_id: category._id } }
    );
  }

  for (const definition of variantDefinitions) {
    const variant = await Variant.findOneAndUpdate(
      { slug: definition.slug },
      {
        $set: { title: definition.title, status: '1' },
        $unset: { type_id: 1, category_id: 1, subcategory_id: 1 },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );

    for (const optionTitle of definition.options) {
      const optionSlug = `${definition.slug}-${slugify(optionTitle)}`;
      const legacyOption = await VariantOption.findOne({
        variant_id: variant._id,
        title: optionTitle,
      });

      if (legacyOption) {
        legacyOption.slug = optionSlug;
        legacyOption.value = optionTitle;
        legacyOption.status = '1';
        await legacyOption.save();
        continue;
      }

      await VariantOption.findOneAndUpdate(
        { slug: optionSlug },
        { $set: { title: optionTitle, value: optionTitle, status: '1', variant_id: variant._id } },
        { upsert: true, setDefaultsOnInsert: true }
      );
    }
  }

  console.log(`Catalog hierarchy repaired for ${categoriesByType.size} product types and ${variantDefinitions.length} reusable variants.`);
  await mongoose.disconnect();
}

repairCatalogHierarchy().catch(async (error) => {
  console.error('Catalog hierarchy repair failed:', error);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});