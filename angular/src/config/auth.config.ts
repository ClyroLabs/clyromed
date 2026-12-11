
/**
 * Configuration for Social Authentication
 * In a production environment, these should be environment variables.
 * 
 * IMPORTANT: Since this is a demo environment, actual OAuth flows are mocked
 * to prevent CORS/Origin errors without a registered domain.
 */
export const AUTH_CONFIG = {
  google: {
    clientId: 'YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com',
    scope: 'profile email'
  },
  facebook: {
    appId: 'YOUR_FACEBOOK_APP_ID',
    version: 'v18.0'
  }
};
