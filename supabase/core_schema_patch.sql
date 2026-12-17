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

-- ============================================================================
-- 4. WAJIB untuk status "Selesai" (front-end memakai 5 status)
--    Tabel orders punya constraint orders_status_check yang hanya mengizinkan
--    4 status lama, sehingga perubahan ke 'Selesai' ditolak database.
-- ============================================================================
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE orders
  ADD CONSTRAINT orders_status_check
  CHECK (status IN ('DP', 'Produksi', 'Pelunasan', 'Siap Kirim', 'Selesai'));

-- order_status_logs mungkin punya constraint serupa pada old_status/new_status.
-- Cek dulu (hasil kosong = tidak ada constraint, tidak perlu apa-apa):
--   SELECT conname, pg_get_constraintdef(oid)
--   FROM pg_constraint
--   WHERE conrelid = 'order_status_logs'::regclass AND contype = 'c';
-- Bila ada yang membatasi status, ganti dengan daftar 5 status, contoh:
--   ALTER TABLE order_status_logs DROP CONSTRAINT <nama_constraint>;
--   ALTER TABLE order_status_logs ADD CONSTRAINT order_status_logs_new_status_check
--     CHECK (new_status IN ('DP','Produksi','Pelunasan','Siap Kirim','Selesai'));
