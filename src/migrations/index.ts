import * as migration_20261202_120514_schema from './20261202_120514_schema';

export const migrations = [
  {
    up: migration_20261202_120514_schema.up,
    down: migration_20261202_120514_schema.down,
    name: '20261202_120514_schema'
  },
];
