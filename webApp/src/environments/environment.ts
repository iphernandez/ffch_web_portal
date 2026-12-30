import { firebaseConfig } from './firebase-config';

export const environment = {
  firebase: firebaseConfig,
  // Continue URL Firebase redirects to after a password-reset email link; must match the deployed app.
  passwordResetContinueUrl: 'https://iphernandez.github.io/ffch_web_portal/#/restablecer-contrasena',
  // Firestore collection watched by the `sendQueuedMail` Cloud Function (functions/index.js); null disables emails.
  mailCollection: 'mail' as string | null,
  // Link included in event confirmation emails.
  eventPageUrl: 'https://iphernandez.github.io/ffch_web_portal/#/evento'
};
