import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';
import { resolveDrizzleCredentials } from './config.ts';

dotenv.config();

const resolved = resolveDrizzleCredentials(process.env);
console.log(
  `[VYBE Drizzle] Target PostgreSQL provider=${resolved.provider} tls=${resolved.tlsEnabled ? 'enabled' : 'disabled'}`
);

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: resolved.dbCredentials,
  verbose: true,
});
