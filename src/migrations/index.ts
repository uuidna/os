import * as migration_20261202_122204_schema from './20261202_122204_schema';

export const migrations = [
  {
    up: migration_20261202_122204_schema.up,
    down: migration_20261202_122204_schema.down,
    name: '20261202_122204_schema'
  },
];
