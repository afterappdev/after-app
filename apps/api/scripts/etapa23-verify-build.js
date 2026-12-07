const fs = require('fs');
const path = require('path');
const admin = fs.readFileSync(
  path.join(__dirname, '../dist/src/admin/accounts/admin-accounts.controller.js'),
  'utf8',
);
const migrations = fs
  .readdirSync(path.join(__dirname, '../prisma/migrations'))
  .filter((n) => fs.statSync(path.join(__dirname, '../prisma/migrations', n)).isDirectory());
console.log(
  JSON.stringify({
    step: 'build_verify',
    main: fs.existsSync(path.join(__dirname, '../dist/src/main.js')),
    admin_cities_route: admin.includes("'cities'"),
    admin_stats_route: admin.includes("'stats'"),
    migration_folders: migrations.length,
    start_prod: 'node dist/src/main.js',
    railway_start: 'npx prisma migrate deploy && npm run start:prod',
  }),
);
