// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import { checkPPIIdentities } from '../scripts/check-ppi-identities.mjs';

const root =
  process.env.CATSYSTEM2_PPI_IDENTITY_FIXTURES ??
  process.env.CATSYSTEM2_PPI_SCENE_FIXTURES ??
  process.env.CATSYSTEM2_PPI_ENVIRONMENT_FIXTURES;
test(
  'every registered original declares its version independently of the JS host API and registry metadata',
  { skip: !root },
  async () => {
    await checkPPIIdentities(root);
  },
);
