require('dotenv').config();
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function main() {
  const url = process.env.DATABASE_URL || '';
  if (!url || url.includes('PASSWORD_SUPABASE_ANDA') || url.includes('change_me')) {
    console.error('[REMOTS DB CHECK] DATABASE_URL di website/.env masih berisi placeholder. Ganti PASSWORD_SUPABASE_ANDA dengan password database Supabase Anda.');
    process.exit(1);
  }

  try {
    await prisma.$queryRaw`SELECT 1`;
    console.log('[REMOTS DB CHECK] Koneksi ke PostgreSQL (Supabase) BERHASIL.');
  } catch (err) {
    console.error('[REMOTS DB CHECK] Gagal terhubung ke database:', err.message);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
