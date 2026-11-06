/**
 * Firebase Web SDK config — safe to keep public (it's not a secret, access is controlled by
 * Firestore/Auth security rules, not by hiding this object). Replace with your project's values
 * from Firebase console → Project settings → General → Your apps → SDK setup and configuration.
 */
export const environment = {
  firebase: {
    apiKey: 'REDACTED_FIREBASE_API_KEY',
    authDomain: 'REDACTED_FIREBASE_AUTH_DOMAIN',
    projectId: 'REDACTED_FIREBASE_PROJECT_ID',
    storageBucket: 'REDACTED_FIREBASE_STORAGE_BUCKET',
    messagingSenderId: 'REDACTED_FIREBASE_MESSAGING_SENDER_ID',
    appId: 'REDACTED_FIREBASE_APP_ID'
  },
  // Continue URL Firebase redirects to after a password-reset email link; must match the deployed app.
  passwordResetContinueUrl: 'https://iphernandez.github.io/ffch_web_portal/#/restablecer-contrasena',
  // Firestore collection watched by the `sendQueuedMail` Cloud Function (functions/index.js); null disables emails.
  mailCollection: 'mail' as string | null,
  // Link included in event confirmation emails.
  eventPageUrl: 'https://iphernandez.github.io/ffch_web_portal/#/evento'
};
