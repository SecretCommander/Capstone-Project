const Joi = require('joi');

const predictRevenueSchema = Joi.object({
  horizon_months: Joi.number().integer().min(1).max(12).default(3).messages({
    'number.min': 'Horizon prediksi minimal 1 bulan',
    'number.max': 'Horizon prediksi maksimal 12 bulan'
  }),
  product_category: Joi.string().trim().allow('', null)
});

module.exports = { predictRevenueSchema };