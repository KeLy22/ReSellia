import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { getAssetUrl, request } from '../api/client';
import { useLocalization } from '../context/LocalizationContext';
import './Profile.css';

// Icons
const EditIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M2 14H14M3.5 10.5L11 3L13 5L5.5 12.5H3.5V10.5Z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);

const LockIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="3" y="7" width="10" height="7" rx="1" stroke="currentColor" strokeWidth="1.5"/>
    <path d="M5 7V4C5 2.34315 6.34315 1 8 1C9.65685 1 11 2.34315 11 4V7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
  </svg>
);

const CheckIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M13 4L6 11L3 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);

export default function Profile() {
  const { t } = useLocalization();
  const { user, setUserData } = useAuth();
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [twoFactorStep, setTwoFactorStep] = useState('idle');
  const [twoFactorOtp, setTwoFactorOtp] = useState('');
  const [showDisableTwoFactorDialog, setShowDisableTwoFactorDialog] = useState(false);
  const [notification, setNotification] = useState({ message: '', type: '' });
  const [loading, setLoading] = useState(false);

  const resolveAvatar = (avatar) => {
    if (!avatar) return "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PGNpcmNsZSBjeD0iMTIiIGN5PSIxMiIgcj0iMTIiIGZpbGw9IiNlMmU4ZjAiLz48cGF0aCBkPSJNMTIgMTJjMi4yMSAwIDQtMS43OSA0LTRzLTEuNzktNC00LTQtNCAxLjc5LTQgNCAxLjc5IDQgNCA0em0wIDJjLTIuNjcgMC04IDEuMzQtOCA0djEuMmExMiAxMiAwIDAgMCAxNiAwVjE4YzAtMi42Ni01LjMzLTQtOC00eiIgZmlsbD0iIzk0YTNiOCIvPjwvc3ZnPg==";
    if (avatar.startsWith('data:')) return avatar;
    if (avatar.startsWith('http://') || avatar.startsWith('https://')) return avatar;
    return getAssetUrl(avatar);
  };

  // The authenticated user's saved avatar is the only persistent image source.
  // This prevents an image selected by another account from leaking between sessions.
  const [avatarPreview, setAvatarPreview] = useState(() => resolveAvatar(user?.avatar));

  useEffect(() => {
    setAvatarPreview(resolveAvatar(user?.avatar));
    localStorage.removeItem('resellia_avatar_preview');
  }, [user?.avatar]);

  const fileInputRef = useRef(null);

  // Profile Form States
  const [profileFormData, setProfileFormData] = useState({
    name: user?.name || '',
    email: user?.email || '',
    phone: user?.phone || '',
  });

  useEffect(() => {
    if (isEditingProfile) return;
    setProfileFormData({
      name: user?.name || '',
      email: user?.email || '',
      phone: user?.phone || '',
    });
  }, [user?.name, user?.email, user?.phone, isEditingProfile]);

  // Password Form States
  const [passwordFormData, setPasswordFormData] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });

  const [errors, setErrors] = useState({});
  const isTwoFactorEnabled = Boolean(user?.twoFactorEnabled);

  // Activity data (would come from API)
  const [activityData] = useState({
    lastLogin: 'Today at 2:45 PM',
    accountStatus: 'Active',
    accountCreated: 'January 15, 2024',
    loginAttempts: '3 successful logins today',
  });

  const validateProfileForm = () => {
    const newErrors = {};
    if (!profileFormData.name.trim()) newErrors.name = 'Name is required';
    if (!profileFormData.email.trim()) newErrors.email = 'Email is required';
    if (profileFormData.email && !isValidEmail(profileFormData.email)) {
      newErrors.email = 'Invalid email format';
    }
    if (!profileFormData.phone.trim()) {
      newErrors.phone = 'Phone number is required';
    } else if (!isValidPhone(profileFormData.phone)) {
      newErrors.phone = 'Phone number must be exactly 11 digits and start with 01';
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const validatePasswordForm = () => {
    const newErrors = {};
    if (!passwordFormData.currentPassword) newErrors.currentPassword = 'Current password is required';
    if (!passwordFormData.newPassword) newErrors.newPassword = 'New password is required';
    if (passwordFormData.newPassword.length < 8) {
      newErrors.newPassword = 'Password must be at least 8 characters';
    }
    if (passwordFormData.newPassword !== passwordFormData.confirmPassword) {
      newErrors.confirmPassword = 'Passwords do not match';
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const isValidEmail = (email) => {
    const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return re.test(email);
  };

  const isValidPhone = (phone) => {
    return /^01\d{9}$/.test(phone);
  };

  const handleSaveProfile = async () => {
    if (!validateProfileForm()) return;

    setLoading(true);
    try {
      const token = localStorage.getItem('resellia_token');
      if (!token) {
        showNotification('Session expired. Please login again.', 'error');
        setLoading(false);
        return;
      }

      const response = await request('/api/auth/update-profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: profileFormData.name,
          email: profileFormData.email,
          phone: profileFormData.phone,
        }),
      });

      if (!response.ok) {
        const data = await response.json();
        showNotification(data.errors?.[0]?.msg || data.message || 'Failed to update profile', 'error');
        setLoading(false);
        return;
      }

      const data = await response.json();
      if (data.user) {
        localStorage.setItem('resellia_user', JSON.stringify(data.user));
        setUserData(data.user, token);
        setIsEditingProfile(false);
        showNotification('Profile updated successfully!', 'success');
      }
    } catch (err) {
      console.error('Save profile error:', err);
      showNotification('Network error: ' + err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleChangePassword = async () => {
    if (!validatePasswordForm()) return;

    setLoading(true);
    try {
      const token = localStorage.getItem('resellia_token');
      if (!token) {
        showNotification('Session expired. Please login again.', 'error');
        setLoading(false);
        return;
      }

      const response = await request('/api/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          currentPassword: passwordFormData.currentPassword,
          newPassword: passwordFormData.newPassword,
        }),
      });

      if (!response.ok) {
        const data = await response.json();
        showNotification(data.errors?.[0]?.msg || data.message || 'Failed to change password', 'error');
        setLoading(false);
        return;
      }

      setIsChangingPassword(false);
      setPasswordFormData({ currentPassword: '', newPassword: '', confirmPassword: '' });
      showNotification('Password changed successfully!', 'success');
    } catch (err) {
      console.error('Change password error:', err);
      showNotification('Network error: ' + err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const resetTwoFactorFlow = () => {
    setTwoFactorStep('idle');
    setTwoFactorOtp('');
  };

  const syncUserState = (updatedUser) => {
    if (!updatedUser) return;
    localStorage.setItem('resellia_user', JSON.stringify(updatedUser));
    setUserData(updatedUser);
  };

  const handleEnableTwoFactor = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('resellia_token');
      if (!token) {
        showNotification('Session expired. Please login again.', 'error');
        return;
      }

      const response = await request('/api/auth/2fa/request-enable', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
      });

      const data = await response.json();
      if (!response.ok) {
        showNotification(data.message || 'Failed to start 2FA setup', 'error');
        return;
      }

      setTwoFactorStep('verify-otp');
      setTwoFactorOtp('');
      showNotification('A verification code was sent to your email.', 'success');
    } catch (err) {
      console.error('Enable 2FA error:', err);
      showNotification('Network error: ' + err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyTwoFactorOtp = async (e) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(twoFactorOtp)) {
      showNotification('Enter the 6-digit verification code.', 'error');
      return;
    }

    setLoading(true);
    try {
      const token = localStorage.getItem('resellia_token');
      if (!token) {
        showNotification('Session expired. Please login again.', 'error');
        return;
      }

      const response = await request('/api/auth/2fa/verify-enable-otp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ otp: twoFactorOtp }),
      });

      const data = await response.json();
      if (!response.ok) {
        showNotification(data.message || 'Failed to verify code', 'error');
        return;
      }

      if (data.user) {
        syncUserState(data.user);
      }
      resetTwoFactorFlow();
      showNotification('Two-factor authentication enabled successfully!', 'success');
    } catch (err) {
      console.error('Verify 2FA OTP error:', err);
      showNotification('Network error: ' + err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDisableTwoFactor = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('resellia_token');
      if (!token) {
        showNotification('Session expired. Please login again.', 'error');
        return;
      }

      const response = await request('/api/auth/2fa/disable', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
      });

      const data = await response.json();
      if (!response.ok) {
        showNotification(data.message || 'Failed to disable 2FA', 'error');
        return;
      }

      if (data.user) {
        syncUserState(data.user);
      }
      resetTwoFactorFlow();
      showNotification('Two-factor authentication disabled.', 'success');
    } catch (err) {
      console.error('Disable 2FA error:', err);
      showNotification('Network error: ' + err.message, 'error');
    } finally {
      setLoading(false);
      setShowDisableTwoFactorDialog(false);
    }
  };

  const handleDisableTwoFactorClick = () => {
    setShowDisableTwoFactorDialog(true);
  };

  const handleCancelDisableTwoFactor = () => {
    if (loading) return;
    setShowDisableTwoFactorDialog(false);
  };

  const handleConfirmDisableTwoFactor = async () => {
    if (loading) return;
    await handleDisableTwoFactor();
  };

  const showNotification = (message, type) => {
    setNotification({ message, type });
    setTimeout(() => setNotification({ message: '', type: '' }), 3000);
  };

  const handleAvatarClick = () => {
    fileInputRef.current?.click();
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate file type
    if (!file.type.startsWith('image/')) {
      showNotification('Please select a valid image file', 'error');
      return;
    }

    // Validate file size (max 5MB)
    if (file.size > 5 * 1024 * 1024) {
      showNotification('Image size must be less than 5MB', 'error');
      return;
    }

    // Only display the image after the server confirms that it was uploaded.
    await uploadImage(file);
    e.target.value = '';
  };

  const uploadImage = async (file) => {
    setLoading(true);
    try {
      const token = localStorage.getItem('resellia_token');
      if (!token) {
        showNotification('Session expired. Please login again.', 'error');
        setLoading(false);
        return;
      }

      const formData = new FormData();
      formData.append('avatar', file);

      const response = await request('/api/auth/upload-avatar', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
        },
        body: formData,
      });

      if (!response.ok) {
        const data = await response.json();
        showNotification(data.message || 'Failed to upload image', 'error');
        setLoading(false);
        return;
      }

      const data = await response.json();
      if (data.user) {
        // update stored user in localStorage AND React context
        localStorage.setItem('resellia_user', JSON.stringify(data.user));
        setUserData(data.user);
        setAvatarPreview(resolveAvatar(data.user.avatar));
        showNotification('Profile picture updated successfully!', 'success');
      }
    } catch (err) {
      console.error('Image upload error:', err);
      showNotification('Network error: ' + err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = () => {
    setIsEditingProfile(false);
    setIsChangingPassword(false);
    resetTwoFactorFlow();
    setErrors({});
    setProfileFormData({
      name: user?.name || '',
      email: user?.email || '',
      phone: user?.phone || '',
    });
    setPasswordFormData({
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
    });
  };

  return (
    <div className="profile-container">
      {notification.message && (
        <div className={`notification notification-${notification.type}`}>
          {notification.message}
        </div>
      )}

      {/* Profile Header with Avatar */}
      <div className="profile-header">
        <div className="profile-avatar-section">
          <div 
            className="profile-avatar" 
            onClick={handleAvatarClick}
            style={{ cursor: 'pointer', position: 'relative', width: '180px', height: '180px', minWidth: '180px', minHeight: '180px' }}
            title={t('uploadProfilePicture') || 'Click to upload profile picture'}
            role="button"
            aria-label={t('uploadProfilePicture') || 'Upload profile picture'}
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleAvatarClick();
              }
            }}
          >
            {avatarPreview && (
              <img 
                src={avatarPreview} 
                alt="Profile" 
                style={{
                  width: '100%',
                  height: '100%',
                  borderRadius: 'inherit',
                  objectFit: 'cover'
                }}
              />
            )}
            <div 
              className="avatar-upload-overlay"
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                backgroundColor: 'rgba(0, 0, 0, 0.3)',
                borderRadius: 'inherit',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                opacity: 0,
                transition: 'opacity 0.3s ease',
              }}
              onMouseEnter={(e) => e.currentTarget.style.opacity = '1'}
              onMouseLeave={(e) => e.currentTarget.style.opacity = '0'}
            >
              <span style={{ color: '#ba9355', fontSize: '12px', fontWeight: 'bold' }}>{t('clickToUpload') || 'CLICK TO UPLOAD'}</span>
            </div>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={handleImageUpload}
            disabled={loading}
          />
          <div className="profile-avatar-info">
            <h1 className="profile-name">{user?.name || 'Admin User'}</h1>
            <p className="profile-email">{user?.email || 'admin@resellia.com'}</p>
          </div>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="profile-content-grid">
        {/* Profile Information Card */}
        <section className="profile-card">
          <div className="profile-card-header">
            <h2>{t('personalInformation') || 'Personal Information'}</h2>
            {!isEditingProfile && !isChangingPassword && twoFactorStep === 'idle' && (
              <button
                className="profile-card-action"
                onClick={() => setIsEditingProfile(true)}
              >
                <EditIcon /> {t('editProfile') || 'Edit Profile'}
              </button>
            )}
          </div>

          {isEditingProfile ? (
            <form className="profile-form">
              <div className="form-group">
                <label htmlFor="name">{t('fullName') || 'Full Name'}</label>
                <input
                  id="name"
                  type="text"
                  value={profileFormData.name}
                  onChange={(e) => setProfileFormData({ ...profileFormData, name: e.target.value })}
                  placeholder="Enter your full name"
                  className={errors.name ? 'error' : ''}
                />
                {errors.name && <span className="error-text">{errors.name}</span>}
              </div>

              <div className="form-group">
                <label htmlFor="email">{t('emailAddress') || 'Email Address'}</label>
                <input
                  id="email"
                  type="email"
                  value={profileFormData.email}
                  onChange={(e) => setProfileFormData({ ...profileFormData, email: e.target.value })}
                  placeholder="Enter your email"
                  className={errors.email ? 'error' : ''}
                />
                {errors.email && <span className="error-text">{errors.email}</span>}
              </div>

              <div className="form-group">
                <label htmlFor="phone">{t('phoneNumber') || 'Phone Number'}</label>
                <input
                  id="phone"
                  type="tel"
                  inputMode="numeric"
                  value={profileFormData.phone}
                  onChange={(e) => {
                    const phone = e.target.value.replace(/\D/g, '').slice(0, 11);
                    setProfileFormData({ ...profileFormData, phone });
                  }}
                  placeholder="01XXXXXXXXX"
                  required
                  maxLength={11}
                  pattern="01[0-9]{9}"
                  className={errors.phone ? 'error' : ''}
                />
                {errors.phone && <span className="error-text">{errors.phone}</span>}
              </div>

              <div className="form-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleSaveProfile}
                  disabled={loading}
                >
                  {loading ? (t('saving') || 'Saving...') : (t('saveChanges') || 'Save Changes')}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleCancel}
                  disabled={loading}
                >
                  {t('cancel') || 'Cancel'}
                </button>
              </div>
            </form>
          ) : (
            <div className="profile-details">
              <div className="detail-row">
                <span className="detail-label">{t('fullName') || 'Full Name'}</span>
                <span className="detail-value">{profileFormData.name}</span>
              </div>
              <div className="detail-row">
                <span className="detail-label">{t('emailAddress') || 'Email Address'}</span>
                <span className="detail-value">{profileFormData.email}</span>
              </div>
              <div className="detail-row">
                <span className="detail-label">{t('phoneNumber') || 'Phone Number'}</span>
                <span className="detail-value">{profileFormData.phone || 'Not provided'}</span>
              </div>
            </div>
          )}
        </section>

        {/* Password & Security Card */}
        <section className="profile-card">
          <div className="profile-card-header">
            <h2>{t('security') || 'Security'}</h2>
            {!isEditingProfile && !isChangingPassword && twoFactorStep === 'idle' && (
              <button
                className="profile-card-action"
                onClick={() => setIsChangingPassword(true)}
              >
                <LockIcon /> {t('changePassword') || 'Change Password'}
              </button>
            )}
          </div>

          {isChangingPassword ? (
            <form className="profile-form">
              <div className="form-group">
                <label htmlFor="current-password">{t('currentPassword') || 'Current Password'}</label>
                <input
                  id="current-password"
                  type="password"
                  value={passwordFormData.currentPassword}
                  onChange={(e) => setPasswordFormData({ ...passwordFormData, currentPassword: e.target.value })}
                  placeholder="Enter current password"
                  className={errors.currentPassword ? 'error' : ''}
                />
                {errors.currentPassword && <span className="error-text">{errors.currentPassword}</span>}
              </div>

              <div className="form-group">
                <label htmlFor="new-password">{t('newPassword') || 'New Password'}</label>
                <input
                  id="new-password"
                  type="password"
                  value={passwordFormData.newPassword}
                  onChange={(e) => setPasswordFormData({ ...passwordFormData, newPassword: e.target.value })}
                  placeholder="Enter new password (min 8 characters)"
                  className={errors.newPassword ? 'error' : ''}
                />
                {errors.newPassword && <span className="error-text">{errors.newPassword}</span>}
              </div>

              <div className="form-group">
                <label htmlFor="confirm-password">{t('confirmPassword') || 'Confirm Password'}</label>
                <input
                  id="confirm-password"
                  type="password"
                  value={passwordFormData.confirmPassword}
                  onChange={(e) => setPasswordFormData({ ...passwordFormData, confirmPassword: e.target.value })}
                  placeholder="Confirm new password"
                  className={errors.confirmPassword ? 'error' : ''}
                />
                {errors.confirmPassword && <span className="error-text">{errors.confirmPassword}</span>}
              </div>

              <div className="form-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleChangePassword}
                  disabled={loading}
                >
                  {loading ? (t('saving') || 'Updating...') : (t('updatePassword') || 'Update Password')}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleCancel}
                  disabled={loading}
                >
                  {t('cancel') || 'Cancel'}
                </button>
              </div>
            </form>
          ) : (
            <div className="security-info">
              <div className="security-item">
                <div className="security-icon success">
                  <CheckIcon />
                </div>
                <div className="security-details">
                  <h3>{t('password') || 'Password'}</h3>
                  <p>{t('securedStrongPassword') || 'Secured with a strong password'}</p>
                </div>
              </div>
              {!isTwoFactorEnabled && twoFactorStep === 'idle' && (
                <div className="security-item security-item-stack">
                  <div className="security-info-block">
                    <div className="security-icon disabled">
                      <LockIcon />
                    </div>
                    <div className="security-details">
                      <h3>{t('twoFactorAuth') || 'Two-Factor Authentication (2FA)'}</h3>
                      <p>{t('notEnabled') || 'Not enabled'}</p>
                    </div>
                  </div>
                  <button type="button" className="btn btn-primary" onClick={handleEnableTwoFactor} disabled={loading}>
                    {loading ? 'Sending...' : (t('enable2FA') || 'Enable 2FA')}
                  </button>
                </div>
              )}

              {!isTwoFactorEnabled && twoFactorStep === 'verify-otp' && (
                <form className="profile-form security-step-form" onSubmit={handleVerifyTwoFactorOtp}>
                  <div className="security-item security-item-stack">
                    <div className="security-info-block">
                      <div className="security-icon disabled">
                        <LockIcon />
                      </div>
                      <div className="security-details">
                        <h3>{t('verifyEmailOtp') || 'Verify Email OTP'}</h3>
                        <p>{t('enterCodeSentToEmail') || 'Enter the code sent to your email to continue setup.'}</p>
                      </div>
                    </div>
                    <div className="form-group">
                      <label htmlFor="two-factor-otp">{t('emailOtp') || 'Email OTP'}</label>
                      <input
                        id="two-factor-otp"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={twoFactorOtp}
                        onChange={(e) => setTwoFactorOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder={t('sixDigitCode') || '6-digit code'}
                        className={errors.twoFactorOtp ? 'error' : ''}
                      />
                    </div>
                    <div className="form-actions">
                      <button type="button" className="btn btn-secondary" onClick={resetTwoFactorFlow} disabled={loading}>
                        {t('cancel') || 'Cancel'}
                      </button>
                      <button type="submit" className="btn btn-primary" disabled={loading}>
                        {loading ? 'Verifying...' : (t('verifyOtp') || 'Verify OTP')}
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {isTwoFactorEnabled && twoFactorStep === 'idle' && (
                <div className="security-item security-item-stack">
                  <div className="security-info-block">
                    <div className="security-icon success">
                      <CheckIcon />
                    </div>
                    <div className="security-details">
                      <h3>{t('twoFactorAuth') || 'Two-Factor Authentication (2FA)'}</h3>
                      <p>{t('enabledEmailOtp') || 'Enabled. Email OTP verification is required at login.'}</p>
                    </div>
                  </div>
                  <div className="form-actions">
                    <button type="button" className="btn btn-secondary" onClick={handleDisableTwoFactorClick} disabled={loading}>
                      {loading ? (t('saving') || 'Updating...') : (t('disable2FA') || 'Disable 2FA')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {showDisableTwoFactorDialog && (
        <div className="two-factor-dialog-backdrop" role="presentation" onClick={handleCancelDisableTwoFactor}>
          <div
            className="two-factor-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="disable-2fa-title"
            aria-describedby="disable-2fa-message"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="disable-2fa-title">{t('disableTwoFactorAuth') || 'Disable Two-Factor Authentication'}</h3>
            <p id="disable-2fa-message">{t('areYouSureDisable2FA') || 'Are you sure you want to disable Two-Factor Authentication?'}</p>
            <div className="two-factor-dialog-actions">
              <button type="button" className="btn btn-primary" onClick={handleConfirmDisableTwoFactor} disabled={loading}>
                {t('yes') || 'Yes'}
              </button>
              <button type="button" className="btn btn-secondary" onClick={handleCancelDisableTwoFactor} disabled={loading}>
                {t('no') || 'No'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
