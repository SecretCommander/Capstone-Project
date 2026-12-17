-- ============================================================================
-- Patch OPSIONAL untuk tabel inti KriyaTrack (jalankan manual di SQL Editor).
-- Backend tetap berfungsi tanpa patch ini (kategori diturunkan dari product_name).
-- ============================================================================

-- 1. Simpan kategori produk secara eksplisit (dipakai analytics & forecast per kategori)
ALTER TABLE orders ADD COLUMN IF NOT EXISTS product_category text;

-- 2. Kode PO harus unik (backend mengulang pembuatan kode bila bentrok)
CREATE UNIQUE INDEX IF NOT EXISTS orders_order_code_key ON orders (order_code);

-- 3. Percepat agregasi forecasting & riwayat status
CREATE INDEX IF NOT EXISTS idx_historical_sales_order_date ON historical_sales (order_date);
CREATE INDEX IF NOT EXISTS idx_order_status_logs_order_id ON order_status_logs (order_id, changed_at);
