# ReSellia Admin Dashboard - Profile & Settings Pages

## Overview

This document provides a comprehensive guide to the new Profile and Settings pages integrated into the ReSellia admin dashboard.

## Profile Page (`Profile.jsx`)

### Features

#### Personal Information Section
- **Full Name**: Edit and update your full name
- **Email Address**: Manage your email with validation
- **Phone Number**: Add and update phone number with format validation
- **User ID**: View your unique system identifier
- **Edit Profile Button**: Toggle between view and edit modes with save/cancel options

#### Security Section
- **Change Password**: Secure password update functionality
  - Current password verification
  - New password with 8+ character requirement
  - Password confirmation matching
- **Two-Factor Authentication**: Visual indicator for 2FA status
- **Security Status Display**: Shows current security settings

#### Activity & Status Section
- **Last Login**: Timestamp of most recent login
- **Account Status**: Real-time account status display
- **Account Created**: Account creation date
- **Today's Activity**: Summary of current day's logins and activities

#### Role & Permissions Section
- **Dashboard Access**: View all marketplace metrics and analytics
- **Catalog Management**: Manage brands, types, categories, and products
- **Seller Management**: Review and manage seller accounts
- **Buyer Management**: Review and manage buyer accounts
- **Settings Management**: Configure platform settings and preferences

### API Endpoints Used
- `PUT /api/auth/update-profile` - Update profile information
- `POST /api/auth/change-password` - Change user password

### Form Validation
- Name: Required, non-empty
- Email: Required, valid email format
- Phone: Optional, valid phone format (min 10 digits)
- Current Password: Required for password change
- New Password: Required, minimum 8 characters
- Password Confirmation: Must match new password

### Storage
- Successful updates are saved to localStorage and backend
- User context is updated automatically via `setUserData()`

## Settings Page (`Settings.jsx`)

### Tabs & Features

#### 1. General Settings
- **Store Name**: Configure marketplace name
- **Store Email**: Set official store email address
- **Store Phone**: Add store contact number
- **Store Address**: Full business address
- **Default Currency**: Select primary currency (USD, BDT,EUR, GBP, CAD)
- **Timezone**: Set system timezone (EST, Asia/Dhaka,CST, MST, PST, UTC)

#### 2. Security Settings
- **Two-Factor Authentication**: Enable/disable toggle
- **Login Notifications**: Alert on account login attempts
- **Suspicious Activity Alerts**: Enable security alerts
- **Session Timeout**: Configure session duration (5-120 minutes)

#### 3. Notification Preferences
- **Email Notifications**: Master toggle for email alerts
- **Order Notifications**: Get alerts for new orders and updates
- **Seller Updates**: Receive seller activity updates
- **Buyer Updates**: Receive buyer activity updates
- **Security Alerts**: Always-on security notification (recommended)
- **Weekly Report**: Optional weekly activity summary
- **Monthly Report**: Optional monthly activity summary

#### 4. Payment Gateway Settings
- **Payment Gateway**: Select provider (Stripe, PayPal, Square)
- **API Key**: Securely store payment API credentials
- **Webhook URL**: Configure webhook endpoint for payment events
- **Test Mode**: Toggle between test and production modes

#### 5. Shipping Settings
- **Default Carrier**: Select shipping provider (FedEx, UPS, USPS, DHL)
- **Domestic Shipping Rate**: Set domestic shipping cost
- **International Shipping Rate**: Set international shipping cost
- **Free Shipping Threshold**: Configure minimum order amount for free shipping

#### 6. Tax Settings
- **Tax Enabled**: Enable/disable tax calculation
- **Default Tax Rate**: Set primary tax percentage
- **Tax Type**: Choose tax system (Sales Tax, VAT, GST)
- **Compound Tax**: Enable/disable compound tax application

#### 7. Localization Settings
- **Default Language**: Select system language (EN, ES, FR, DE)
- **Supported Languages**: Array of available languages
- **Primary Currency**: Main transaction currency
- **Supported Currencies**: Multiple currency support
- **Date Format**: Choose date display format (MM/DD/YYYY, DD/MM/YYYY, YYYY-MM-DD)

### Storage & Persistence
- All settings are saved to localStorage with keys:
  - `resellia_general_settings`
  - `resellia_security_settings`
  - `resellia_notification_settings`
  - `resellia_payment_settings`
  - `resellia_shipping_settings`
  - `resellia_tax_settings`
  - `resellia_localization_settings`

### User Experience
- Real-time toggle switches for boolean settings
- Tab-based navigation for organization
- Inline edit mode with save/cancel buttons
- Notification feedback on successful saves
- Form validation before submission

## Design & Styling

### Color Scheme
- **Primary Accent**: Gold (#ba9355) - Admin actions and highlights
- **Success**: Green (#64c896) - Active status and confirmations
- **Background**: Dark blue gradient (rgba(15, 20, 25) - Professional dark theme
- **Text**: Light gray (#e8e8e8) - High contrast readability

### Typography
- **Headers**: Cormorant Garamond (serif) for elegance
- **Body**: Manrope (sans-serif) for clarity and modern look

### Responsive Design
- Mobile-first approach
- Fully responsive layouts
- Optimized for screens 480px and larger

## Backend Integration Requirements

### For Profile Page to Work Fully:
```javascript
// Required endpoint: PUT /api/auth/update-profile
// Body: { name, email, phone }
// Response: { user: { ...updatedUserObject }, message: "Success" }

// Required endpoint: POST /api/auth/change-password
// Body: { currentPassword, newPassword }
// Response: { message: "Password updated successfully" }
```

### Current Backend Implementation
The profile update endpoint is already implemented at:
- File: `backend/routes/auth.js`
- Endpoint: `PUT /api/auth/update-profile`

The change password endpoint needs to be added if not already present.

## File Structure

```
frontend/src/pages/
├── Profile.jsx          # Main profile component
├── Profile.css          # Profile page styles
├── Settings.jsx         # Settings component
├── Settings.css         # Settings page styles
└── Dashboard.jsx        # Updated with Profile/Settings integration
```

## Usage in Dashboard

The Profile and Settings pages are integrated as sections within the Dashboard:

1. **Navigation**: Sidebar navigation items link to these pages
2. **URL Structure**: `/dashboard/profile` and `/dashboard/settings`
3. **Auth Context**: Uses `useAuth()` hook for user data and `setUserData()` for updates
4. **State Management**: Manages own form states with local React state

## Future Enhancements

1. **2FA Implementation**: Add actual 2FA setup and verification flow
2. **Audit Logging**: Track all setting changes with timestamps
3. **Bulk Settings Export/Import**: Allow configuration backup and restore
4. **User Management Page**: Add team member management under Settings
5. **Advanced Security**: IP whitelist, device management, session history
6. **Multi-language Support**: Add full i18n implementation
7. **API Sync**: Real-time sync with database for all settings
8. **Permission Levels**: Role-based setting visibility and modification

## Testing Checklist

- [ ] Profile form validation works correctly
- [ ] Password change requirements are enforced
- [ ] All settings tabs load without errors
- [ ] Toggle switches update correctly
- [ ] Form submissions save to localStorage
- [ ] Notification messages appear and disappear
- [ ] Mobile responsive behavior works
- [ ] Dark theme is consistent across both pages
- [ ] Navigation between tabs is smooth
- [ ] Edit mode transitions are fluid
- [ ] Error messages display appropriately
- [ ] Successful save notifications appear

## Troubleshooting

### Profile update fails
- Check that authentication token is valid
- Verify backend API endpoint is accessible
- Check browser console for detailed error messages

### Settings not persisting
- Ensure localStorage is enabled in browser
- Check localStorage quota hasn't been exceeded
- Verify no browser privacy mode interference

### Styling issues
- Clear browser cache
- Check CSS file imports in component
- Verify no conflicting CSS from other files

## Support

For issues or feature requests related to these pages, refer to the main ReSellia documentation or contact the development team.
