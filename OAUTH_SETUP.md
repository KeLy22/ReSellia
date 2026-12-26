# OAuth Setup Guide for ReSellia

This guide explains how to set up OAuth authentication with Google, Facebook, and GitHub.

## Prerequisites

Make sure you have:
- Backend running on `http://localhost:5000`
- Frontend running on `http://localhost:5173`
- Backend packages installed: `passport`, `passport-google-oauth20`, `passport-facebook`, `passport-github2`

---

## 1. Google OAuth Setup

### Step 1: Create a Google Cloud Project
1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Click "Create Project" and enter a project name (e.g., "ReSellia")
3. Wait for the project to be created, then select it

### Step 2: Enable the Google+ API
1. In the Cloud Console, search for "Google+ API"
2. Click on it and press "Enable"
3. Go to "Credentials" in the left sidebar

### Step 3: Create OAuth 2.0 Credentials
1. Click "Create Credentials" → "OAuth 2.0 Client ID"
2. Choose "Web application"
3. Under "Authorized JavaScript origins", add:
   - `http://localhost:5000`
4. Under "Authorized redirect URIs", add:
   - `http://localhost:5000/api/auth/google/callback`
5. Click "Create" and copy the Client ID and Client Secret

### Step 4: Add to Backend .env
```
GOOGLE_CLIENT_ID=your-client-id-here
GOOGLE_CLIENT_SECRET=your-client-secret-here
GOOGLE_CALLBACK_URL=http://localhost:5000/api/auth/google/callback
```

---

## 2. Facebook OAuth Setup

### Step 1: Create a Facebook App
1. Go to [Facebook Developers](https://developers.facebook.com/)
2. Click "My Apps" → "Create App"
3. Choose "Consumer" as the app type
4. Fill in the app name and contact email
5. Complete the setup steps

### Step 2: Configure Facebook Login
1. Go to your app's dashboard
2. Click "Add Product" and find "Facebook Login"
3. Click "Set Up"
4. Choose "Web" as the platform
5. Go to "Facebook Login" → "Settings"

### Step 3: Configure Valid Redirect URIs
1. In the "Valid OAuth Redirect URIs" field, add:
   ```
   http://localhost:5000/api/auth/facebook/callback
   ```
2. Click "Save Changes"

### Step 4: Get Your Credentials
1. Go to "Settings" → "Basic"
2. Copy your App ID and App Secret

### Step 5: Add to Backend .env
```
FACEBOOK_APP_ID=your-app-id-here
FACEBOOK_APP_SECRET=your-app-secret-here
FACEBOOK_CALLBACK_URL=http://localhost:5000/api/auth/facebook/callback
```

---

## 3. GitHub OAuth Setup

### Step 1: Create a GitHub OAuth App
1. Go to [GitHub Developer Settings](https://github.com/settings/developers)
2. Click "New OAuth App"
3. Fill in the following:
   - **Application name**: ReSellia
   - **Homepage URL**: `http://localhost:5173`
   - **Authorization callback URL**: `http://localhost:5000/api/auth/github/callback`
4. Click "Create OAuth App"

### Step 2: Get Your Credentials
1. You'll see "Client ID" and "Client Secret"
2. If you need to regenerate the secret, click "Generate a new client secret"

### Step 3: Add to Backend .env
```
GITHUB_CLIENT_ID=your-client-id-here
GITHUB_CLIENT_SECRET=your-client-secret-here
GITHUB_CALLBACK_URL=http://localhost:5000/api/auth/github/callback
```

---

## 4. Update Backend .env File

Copy all credentials to your `backend/.env` file:

```env
# Google OAuth
GOOGLE_CLIENT_ID=xxxxxxxxxxxx.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=GOCSPX-xxxxxxxxxxxxxxxxxxxx
GOOGLE_CALLBACK_URL=http://localhost:5000/api/auth/google/callback

# Facebook OAuth
FACEBOOK_APP_ID=xxxxxxxxxxxx
FACEBOOK_APP_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxx
FACEBOOK_CALLBACK_URL=http://localhost:5000/api/auth/facebook/callback

# GitHub OAuth
GITHUB_CLIENT_ID=xxxxxxxxxxxxxxxxxxxx
GITHUB_CLIENT_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
GITHUB_CALLBACK_URL=http://localhost:5000/api/auth/github/callback
```

---

## 5. How It Works

### User Flow:
1. User clicks "Sign in with Google/Facebook/GitHub" button on the login page
2. Frontend redirects to `http://localhost:5000/api/auth/{provider}`
3. Backend redirects to the OAuth provider
4. User logs in with their OAuth provider account
5. OAuth provider redirects back to the callback URL with authorization code
6. Backend exchanges the code for user information
7. Backend checks if user exists in database:
   - If exists: Links the OAuth account and logs them in
   - If doesn't exist: Creates a new user with that OAuth account
8. Backend generates a JWT token
9. Backend redirects to `http://localhost:5173/dashboard?token={jwt}`
10. Frontend stores the token and redirects to the dashboard

### User Creation:
When a new user signs in via OAuth:
- A new account is automatically created with:
  - Email from OAuth provider
  - Display name from OAuth provider
  - Role: "buyer" (default)
  - Provider info stored in `googleId`, `facebookId`, or `githubId`

### Account Linking:
If a user already exists with the same email, their OAuth account is automatically linked to their existing account.

---

## 6. Production Deployment

When deploying to production:

### Update Callback URLs:
Change all callback URLs to your production domain:
```
https://yourdomain.com/api/auth/{provider}/callback
```

### Update Environment Variables:
- Set `FRONTEND_URL` to your production frontend URL
- Update all OAuth callback URLs
- Use strong `SESSION_SECRET` and `JWT_SECRET`
- Set `NODE_ENV=production`
- Use `SMTP_SECURE=true` for email

### For Each OAuth Provider:

**Google:**
- Add `https://yourdomain.com` to Authorized JavaScript origins
- Update callback URL in Google Cloud Console

**Facebook:**
- Add production domain in App Domains
- Update Valid OAuth Redirect URIs

**GitHub:**
- Update Authorization callback URL in OAuth app settings

---

## 7. Testing

### Test Google Login:
1. Navigate to `http://localhost:5173/login`
2. Click "Sign in with Google"
3. Choose or enter a Google account
4. You should be redirected to the dashboard
5. Check the browser console to verify the token is stored

### Test Facebook Login:
1. Navigate to `http://localhost:5173/login`
2. Click "Sign in with Facebook"
3. Log in with your Facebook account
4. You should be redirected to the dashboard

### Test GitHub Login:
1. Navigate to `http://localhost:5173/login`
2. Click "Sign in with GitHub"
3. Authorize the application
4. You should be redirected to the dashboard

---

## 8. Troubleshooting

### "Invalid Client ID" Error
- Double-check the OAuth credentials in `.env`
- Ensure the Client ID and Secret are correct
- Restart the backend after changing `.env`

### "Redirect URI mismatch"
- The callback URL doesn't match the one registered with the OAuth provider
- Update the callback URL to match exactly in both the provider settings and `.env`

### Users not being created
- Check MongoDB connection is working
- Check that buyer role exists in the database
- Check backend console for error messages

### Token not being stored
- Check that the frontend is properly storing the token in localStorage
- Verify the OAuth callback is redirecting to the correct URL with token parameter
- Check browser console for errors

---

## 9. Additional Configuration

### To use different email providers for password reset:
Update the `SMTP_*` variables in `.env`

### To customize user roles for OAuth users:
Edit the `getOrCreateRole` function in `config/passport.js`

### To add additional OAuth providers:
1. Install the Passport strategy
2. Add configuration in `config/passport.js`
3. Add routes in `routes/auth.js`
4. Add button to frontend
