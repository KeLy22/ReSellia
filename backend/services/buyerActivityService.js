const BuyerProductActivity = require('../models/BuyerProductActivity');

const recordBuyerProductActivity = async ({ userId, productId, activityType }) => {
  const filter = { user_id: userId, product_id: productId, activity_type: activityType };
  const update = {
    $inc: { count: 1 },
    $set: { last_activity_at: new Date() },
  };

  try {
    return await BuyerProductActivity.findOneAndUpdate(filter, update, {
      new: true,
      upsert: true,
      setDefaultsOnInsert: false,
    });
  } catch (error) {
    if (error?.code !== 11000) throw error;
    return BuyerProductActivity.findOneAndUpdate(filter, update, { new: true });
  }
};

module.exports = { recordBuyerProductActivity };
