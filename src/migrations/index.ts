import * as migration_20261202_122204_schema from './20261202_122204_schema';
import * as migration_20261209_202139_payload_beta_13 from './20261209_202139_payload_beta_13';

export const migrations = [
  {
    up: migration_20261202_122204_schema.up,
    down: migration_20261202_122204_schema.down,
    name: '20261202_122204_schema',
  },
  {
    up: migration_20261209_202139_payload_beta_13.up,
    down: migration_20261209_202139_payload_beta_13.down,
    name: '20261209_202139_payload_beta_13'
  },
];
