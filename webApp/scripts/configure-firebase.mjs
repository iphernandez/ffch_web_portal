import { writeFileSync } from 'node:fs';

try {
  process.loadEnvFile('.env');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const fields = {
  apiKey: 'FIREBASE_API_KEY',
  authDomain: 'FIREBASE_AUTH_DOMAIN',
  projectId: 'FIREBASE_PROJECT_ID',
  storageBucket: 'FIREBASE_STORAGE_BUCKET',
  messagingSenderId: 'FIREBASE_MESSAGING_SENDER_ID',
  appId: 'FIREBASE_APP_ID',
};

const missing = Object.values(fields).filter((name) => !process.env[name]);
if (missing.length) {
  throw new Error(`Missing Firebase configuration: ${missing.join(', ')}. See webApp/.env.example.`);
}

const config = Object.fromEntries(
  Object.entries(fields).map(([field, name]) => [field, process.env[name]]),
);
writeFileSync('src/environments/firebase-config.ts', `export const firebaseConfig = ${JSON.stringify(config, null, 2)};\n`);
