# Database Integration Implementation Guide

## Overview
This document outlines the complete database persistence implementation for the Profile and Settings pages, enabling all changes to be stored in MongoDB.

---

## 1. Backend Implementation

### 1.1 User Model Update
**File:** `backend/models/User.js`
- **Added:** `phone` field (optional, string with default null)
- **Purpose:** Store user phone number for profile management

```javascript
phone: {
  type: String,
  default: null,
  trim: true,
}
```

### 1.2 New Settings Model
**File:** `backend/models/Settings.js` (NEW)
- **Purpose:** Store marketplace-level and user-specific settings
- **Structure:** Fields for all 7 settings tabs:
  - **General:** websiteName, websiteEmail, websitePhone, websiteAddress, currency, timezone
  - **Security:** twoFactorEnabled, sessionTimeout, loginNotifications, suspiciousActivityAlerts
  - **Notifications:** emailNotifications, orderNotifications, sellerUpdates, securityAlerts, weeklyReport, monthlyReport
  - **Payment:** paymentGateway, testMode, webhookUrl
  - **Shipping:** defaultCarrier, domesticRate, internationalRate, freeShippingThreshold
  - **Tax:** taxEnabled, defaultTaxRate, taxType, compoundTax
  - **Localization:** defaultLanguage, supportedLanguages, primaryCurrency, supportedCurrencies, dateFormat

### 1.3 Authentication Routes Updates
**File:** `backend/routes/auth.js`

#### Updated Endpoint: PUT /api/auth/update-profile
- **Added validation:** `phone` field validation
- **Added field:** `phone` now included in user update
- **Validation rule:** Optional, trimmed string

#### New Endpoint: POST /api/auth/change-password
- **Route:** `POST /api/auth/change-password`
- **Authentication:** Required (Bearer token)
- **Request Body:**
  ```json
  {
    "currentPassword": "string (required)",
    "newPassword": "string (required, min 8 chars)"
  }
  ```
- **Validation:**
  - Current password must be provided
  - New password min 8 characters
- **Process:**
  1. Find user with password field
  2. Verify current password using `matchPassword()` method
  3. Hash and save new password
  4. Return success response
- **Error Handling:**
  - 401: Current password is incorrect
  - 404: User not found
  - 400: Validation errors

#### New Endpoint: GET /api/auth/settings
- **Route:** `GET /api/auth/settings`
- **Authentication:** Required (Bearer token)
- **Process:**
  1. Find existing settings for user
  2. If not found, create default settings
  3. Return settings object
- **Response:**
  ```json
  {
    "success": true,
    "data": { /* settings object */ }
  }
  ```

#### New Endpoint: PUT /api/auth/settings
- **Route:** `PUT /api/auth/settings`
- **Authentication:** Required (Bearer token)
- **Request Body:** Any combination of settings fields
- **Process:**
  1. Find existing settings for user
  2. Create new settings document if doesn't exist
  3. Merge request body with existing settings
  4. Update `updated_at` timestamp
  5. Save and return updated settings
- **Response:**
  ```json
  {
    "success": true,
    "message": "Settings updated successfully",
    "data": { /* updated settings */ }
  }
  ```

---

## 2. Frontend Implementation

### 2.1 Profile Component Updates
**File:** `frontend/src/pages/Profile.jsx`

#### Already Implemented:
- Form validation for name, email, phone
- Password validation with confirmation match
- Profile editing UI with toggles
- Password change UI with toggles
- Notification system

#### API Integration:
- **handleSaveProfile():** Sends PUT request to `/api/auth/update-profile`
  - Sends: name, email, phone
  - Updates user context on success
  - Shows error notification on failure

- **handleChangePassword():** Sends POST request to `/api/auth/change-password`
  - Sends: currentPassword, newPassword
  - Clears form on success
  - Shows appropriate error messages

### 2.2 Settings Component Updates
**File:** `frontend/src/pages/Settings.jsx`

#### Initialization:
- **useEffect Hook:** Fetches settings from database on component mount
- **Endpoint:** GET `/api/auth/settings`
- **Process:**
  1. Get authentication token from localStorage
  2. Fetch current settings from API
  3. Update all state objects with API data
  4. Fall back to defaults if fetch fails

#### Save Operations:
All tab save handlers now use API instead of localStorage:

- **handleSaveGeneral():**
  - Endpoint: PUT `/api/auth/settings`
  - Fields: websiteName, websiteEmail, websitePhone, websiteAddress, currency, timezone

- **handleSavePayment():**
  - Endpoint: PUT `/api/auth/settings`
  - Fields: paymentGateway, testMode, webhookUrl

- **handleSaveShipping():**
  - Endpoint: PUT `/api/auth/settings`
  - Fields: defaultCarrier, domesticRate, internationalRate, freeShippingThreshold

- **handleSaveTax():**
  - Endpoint: PUT `/api/auth/settings`
  - Fields: taxEnabled, defaultTaxRate, taxType, compoundTax

- **handleSaveLocalization():**
  - Endpoint: PUT `/api/auth/settings`
  - Fields: defaultLanguage, supportedLanguages, primaryCurrency, supportedCurrencies, dateFormat

#### Toggle Operations:
Real-time updates with database persistence:

- **handleNotificationToggle(key):**
  - Updates notificationSettings state
  - Sends PUT request to `/api/auth/settings` with all notification preferences
  - Shows success/error notification

- **handleSecurityToggle(key):**
  - Updates securitySettings state
  - Sends PUT request to `/api/auth/settings` with all security settings
  - Shows success/error notification

---

## 3. Data Flow

### Profile Update Flow
```
User edits Profile → handleSaveProfile() 
→ PUT /api/auth/update-profile 
→ Backend validates & updates User model 
→ Returns updated user object 
→ Frontend updates AuthContext 
→ Frontend updates localStorage as backup
→ Shows success notification
```

### Password Change Flow
```
User enters passwords → validatePasswordForm()
→ handleChangePassword()
→ POST /api/auth/change-password
→ Backend verifies current password
→ Backend hashes & saves new password
→ Frontend clears form
→ Shows success notification
```

### Settings Update Flow
```
User edits setting → handleSave[Tab]()
→ PUT /api/auth/settings
→ Backend finds/creates Settings doc
→ Backend merges & saves new values
→ Frontend state updated
→ Shows success notification
```

### Settings Toggle Flow
```
User clicks toggle → handleToggle(key)
→ Frontend state updated immediately
→ PUT /api/auth/settings (async)
→ Backend saves to database
→ Shows confirmation notification
```

---

## 4. Authentication & Security

### Bearer Token Handling
All API requests include authentication header:
```javascript
'Authorization': `Bearer ${token}`
```

### Token Retrieval
Token is retrieved from localStorage:
```javascript
const token = localStorage.getItem('resellia_token');
```

### Error Handling
- 401 errors: Session expired message
- 404 errors: Resource not found
- 400 errors: Validation failed, display error message
- 500 errors: Server error

### Password Verification
- Uses bcrypt `matchPassword()` method
- Compares hashed password with input
- Prevents plaintext password exposure

---

## 5. Testing Checklist

### Profile Page
- [ ] Edit personal information (name, email, phone)
- [ ] Verify data saves to database
- [ ] Change password with validation
- [ ] Verify password change persists
- [ ] Test error handling (invalid email, password mismatch)
- [ ] Verify notification messages appear

### Settings Page
- [ ] Load settings from database on initial page load
- [ ] Edit General settings (website name, email, phone, address, currency, timezone)
- [ ] Edit Security settings (2FA, session timeout, notifications)
- [ ] Toggle notification preferences
- [ ] Edit Payment settings (gateway, webhook URL)
- [ ] Edit Shipping settings (carrier, rates, free shipping threshold)
- [ ] Edit Tax settings (tax rate, type, compound tax)
- [ ] Edit Localization settings (languages, currencies, date format)
- [ ] Verify all changes persist to database
- [ ] Test error handling and session expiration
- [ ] Verify notification messages for each save

### Integration Tests
- [ ] Create new user and verify default settings created
- [ ] Edit profile and settings in same session
- [ ] Logout and login again, verify all data persists
- [ ] Test with multiple users to verify data isolation
- [ ] Test with network errors to verify error handling

---

## 6. Files Modified/Created

### New Files
- `backend/models/Settings.js` - Settings data model

### Modified Files
- `backend/models/User.js` - Added phone field
- `backend/routes/auth.js` - Added 3 new endpoints, updated 1 endpoint
- `frontend/src/pages/Profile.jsx` - API integration for save/password change
- `frontend/src/pages/Settings.jsx` - API integration for all operations

### Unchanged
- `frontend/src/pages/Dashboard.jsx` - No changes needed
- All styling files remain the same
- All other backend models unchanged

---

## 7. Environment Variables Required

Ensure these are set in backend `.env`:
- `MONGODB_URI` - MongoDB connection string
- `JWT_SECRET` - JWT signing secret
- `JWT_EXPIRE` - Token expiration time
- `FRONTEND_URL` - Frontend URL for redirects (default: http://localhost:5173)

---

## 8. API Endpoints Summary

| Method | Endpoint | Auth | Purpose |
|--------|----------|------|---------|
| PUT | `/api/auth/update-profile` | ✓ | Update user profile (name, email, phone) |
| POST | `/api/auth/change-password` | ✓ | Change user password |
| GET | `/api/auth/settings` | ✓ | Fetch user settings |
| PUT | `/api/auth/settings` | ✓ | Update user settings |

---

## 9. Error Messages

### Profile Errors
- "Session expired. Please login again." - No token found
- "Name must be at least 2 characters" - Validation failed
- "Please enter a valid email" - Invalid email format
- "Email already in use" - Email taken by another user
- "Current password is incorrect" - Wrong password for change
- "Password must be at least 8 characters" - Password too short
- "Network error: [message]" - Network/server error

### Settings Errors
- "Session expired. Please login again." - No token found
- "Website name is required" - Empty website name
- "Failed to save settings" - API error
- "Network error: [message]" - Network/server error

---

## 10. Success Indicators

### Profile Page
- Profile updated message appears
- User data context reflects changes
- Password change form clears
- Password changed message appears

### Settings Page
- Settings load on page initial mount
- Save message appears for each tab
- Toggle changes persist (API call succeeds)
- Different sections save independently
- Session expiration handled gracefully

---

## 11. Future Enhancements

- Add 2FA implementation (currently toggle only)
- Add webhook URL validation
- Add settings export/import
- Add audit logging for settings changes
- Add setting version history
- Add bulk user settings management for admins
- Add settings templates for common use cases
- Add setting validation on backend for all fields

---

## Implementation Complete ✓

All database integration for Profile and Settings pages is now complete. Users can:
- Edit their profile (name, email, phone) with database persistence
- Change their password securely
- Manage marketplace settings across 7 configuration tabs
- Toggle notification and security preferences in real-time
- Have all changes automatically saved to MongoDB

The implementation includes proper error handling, authentication verification, and user notifications for all operations.
