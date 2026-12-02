import * as migration_20261202_115523_schema from './20261202_115523_schema';

export const migrations = [
  {
    up: migration_20261202_115523_schema.up,
    down: migration_20261202_115523_schema.down,
    name: '20261202_115523_schema'
  },
];
