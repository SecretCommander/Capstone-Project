const supabase = require('../config/supabase');
const {
  createOrderSchema,
  updateStatusSchema,
  getOrdersQuerySchema,
  STATUS_FLOW
} = require('../validations/orderValidation');

// Kode PO unik, contoh: PO-20261211-A7K2 (tanggal + 4 karakter acak)
const generateOrderCode = () => {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, '0');
  return `PO-${date}-${rand}`;
};

const UNIQUE_VIOLATION = '23505';
const MAX_CODE_RETRY = 5;

// POST /api/v1/orders
const createOrder = async (req, res) => {
  const { error, value } = createOrderSchema.validate(req.body, { abortEarly: false });
  if (error) {
    return res.status(400).json({
      status: 'fail',
      message: 'Input pesanan tidak valid',
      errors: error.details.map((d) => d.message)
    });
  }

  const totalPrice = value.quantity * value.unit_price;
  if (value.dp_amount > totalPrice) {
    return res.status(400).json({
      status: 'fail',
      message: 'Nominal DP tidak boleh melebihi total harga pesanan'
    });
  }

  const remainingAmount = totalPrice - value.dp_amount;
  // Coba ulang bila kode PO kebetulan bentrok (butuh constraint UNIQUE pada orders.order_code)
  let order = null;
  let insertError = null;

  for (let attempt = 0; attempt < MAX_CODE_RETRY; attempt += 1) {
    const result = await supabase
      .from('orders')
      .insert([
        {
          order_code: generateOrderCode(),
          customer_name: value.customer_name,
          contact: value.contact,
          product_name: value.product_name,
          custom_spec: value.custom_spec,
          quantity: value.quantity,
          unit_price: value.unit_price,
          total_price: totalPrice,
          dp_amount: value.dp_amount,
          remaining_amount: remainingAmount,
          shipping_address: value.shipping_address,
          status: 'DP'
        }
      ])
      .select()
      .single();

    order = result.data;
    insertError = result.error;

    if (!insertError || insertError.code !== UNIQUE_VIOLATION) break;
  }

  if (insertError) {
    console.error('[createOrder] insert gagal:', insertError.message);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal menyimpan pesanan ke database'
    });
  }

  const { error: logError } = await supabase.from('order_status_logs').insert([
    {
      order_id: order.id,
      old_status: null,
      new_status: 'DP',
      note: 'Pesanan PO dibuat'
    }
  ]);
  if (logError) console.error('[createOrder] log status gagal:', logError.message);

  return res.status(201).json({
    status: 'success',
    message: 'Pesanan PO berhasil dibuat',
    data: order
  });
};

// GET /api/v1/orders?status=DP&search=Rina
const getOrders = async (req, res) => {
  const { error: queryError, value: filters } = getOrdersQuerySchema.validate(req.query, {
    abortEarly: false
  });
  if (queryError) {
    return res.status(400).json({
      status: 'fail',
      message: 'Parameter pencarian tidak valid',
      errors: queryError.details.map((d) => d.message)
    });
  }
  const { status, search } = filters;

  let query = supabase
    .from('orders')
    .select('*')
    .order('created_at', { ascending: false });

  if (status) {
    query = query.eq('status', status);
  }

  if (search) {
    query = query.or(
      `customer_name.ilike.%${search}%,order_code.ilike.%${search}%,product_name.ilike.%${search}%`
    );
  }

  const { data, error } = await query;

  if (error) {
    console.error('[getOrders] query gagal:', error.message);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal mengambil daftar pesanan'
    });
  }

  return res.json({
    status: 'success',
    count: data.length,
    data
  });
};

// PATCH /api/v1/orders/:id/status
const updateOrderStatus = async (req, res) => {
  const { id } = req.params;
  const { error, value } = updateStatusSchema.validate(req.body, { abortEarly: false });

  if (error) {
    return res.status(400).json({
      status: 'fail',
      message: 'Input perubahan status tidak valid',
      errors: error.details.map((d) => d.message)
    });
  }

  const { data: existingOrder, error: fetchError } = await supabase
    .from('orders')
    .select('*')
    .eq('id', id)
    .single();

  if (fetchError || !existingOrder) {
    return res.status(404).json({
      status: 'fail',
      message: 'Pesanan tidak ditemukan'
    });
  }

  // Status tidak boleh mundur (boleh tetap di status yang sama, mis. untuk mencatat pembayaran)
  if (STATUS_FLOW.indexOf(value.status) < STATUS_FLOW.indexOf(existingOrder.status)) {
    return res.status(400).json({
      status: 'fail',
      message: `Status tidak boleh mundur dari ${existingOrder.status} ke ${value.status}`
    });
  }

  const currentRemaining = Number(existingOrder.remaining_amount);
  if (value.additional_payment > currentRemaining) {
    return res.status(400).json({
      status: 'fail',
      message: `Pembayaran melebihi sisa tagihan (sisa Rp${currentRemaining.toLocaleString('id-ID')})`
    });
  }

  const newRemaining = currentRemaining - value.additional_payment;

  if (value.status === 'Siap Kirim' && newRemaining > 0) {
    return res.status(400).json({
      status: 'fail',
      message: `Status Siap Kirim ditolak karena sisa pembayaran masih Rp${newRemaining.toLocaleString('id-ID')}`
    });
  }

  const { data: updatedOrder, error: updateError } = await supabase
    .from('orders')
    .update({
      status: value.status,
      remaining_amount: newRemaining,
      updated_at: new Date().toISOString()
    })
    .eq('id', id)
    .select()
    .single();

  if (updateError) {
    console.error('[updateOrderStatus] update gagal:', updateError.message);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal memperbarui status pesanan'
    });
  }

  const { error: logError } = await supabase.from('order_status_logs').insert([
    {
      order_id: id,
      old_status: existingOrder.status,
      new_status: value.status,
      note: value.note || `Status diubah menjadi ${value.status}`
    }
  ]);
  if (logError) console.error('[updateOrderStatus] log status gagal:', logError.message);

  return res.json({
    status: 'success',
    message: 'Status pesanan berhasil diperbarui',
    data: updatedOrder
  });
};

// GET /api/v1/orders/:id
const getOrderById = async (req, res) => {
  const { id } = req.params;

  const { data: order, error: orderError } = await supabase
    .from('orders')
    .select('*')
    .eq('id', id)
    .single();

  if (orderError || !order) {
    return res.status(404).json({
      status: 'fail',
      message: 'Pesanan tidak ditemukan'
    });
  }

  const { data: logs } = await supabase
    .from('order_status_logs')
    .select('*')
    .eq('order_id', id)
    .order('created_at', { ascending: true });

  return res.json({
    status: 'success',
    data: {
      ...order,
      status_logs: logs || []
    }
  });
};

module.exports = { createOrder, getOrders, updateOrderStatus, getOrderById };