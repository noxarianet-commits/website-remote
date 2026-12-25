require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const argon2 = require('argon2');

const prisma = new PrismaClient();

async function main() {
  const username = process.env.ADMIN_USERNAME || 'admin';
  let passwordHash = process.env.ADMIN_PASSWORD_HASH;

  if (!passwordHash || passwordHash.includes('replace_with_generated')) {
    const fallbackPassword = process.env.ADMIN_INITIAL_PASSWORD || 'RemotsAdmin!2026';
    passwordHash = await argon2.hash(fallbackPassword, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 4,
    });
    console.warn('[REMOTS SEED] ADMIN_PASSWORD_HASH not configured in .env; generated hash for initial admin.');
  }

  await prisma.admin.upsert({
    where: { username },
    update: {},
    create: {
      username,
      passwordHash,
      displayName: 'Primary Administrator',
      role: 'SUPER_ADMIN',
      isActive: true,
    },
  });

  const defaultSettings = [
    {
      key: 'connection_code_ttl_seconds',
      value: '300',
      description: 'Lifetime of generated connection codes in seconds (default 5 minutes).',
    },
    {
      key: 'request_ttl_seconds',
      value: '90',
      description: 'Lifetime of pending connection approval requests in seconds.',
    },
    {
      key: 'max_session_duration_seconds',
      value: '0',
      description: 'Maximum duration of a remote session in seconds (0 = unlimited until user ends).',
    },
    {
      key: 'heartbeat_timeout_seconds',
      value: '90',
      description: 'Seconds without heartbeat before a device is considered offline.',
    },
    {
      key: 'allow_new_registrations',
      value: 'true',
      description: 'Allow new Android devices to register with the server.',
    },
    {
      key: 'require_accessibility_for_input',
      value: 'true',
      description: 'Require target device AccessibilityService permission for remote input.',
    },
  ];

  for (const setting of defaultSettings) {
    await prisma.appSetting.upsert({
      where: { key: setting.key },
      update: {},
      create: setting,
    });
  }

  console.log('[REMOTS SEED] Admin and default AppSettings seeded successfully.');
}

main()
  .catch((err) => {
    console.error('[REMOTS SEED ERROR]', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
