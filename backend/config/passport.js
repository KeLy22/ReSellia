const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const FacebookStrategy = require('passport-facebook').Strategy;
const GitHubStrategy = require('passport-github2').Strategy;
const User = require('../models/User');
const Role = require('../models/Role');
const mongoose = require('mongoose');

const getOrCreateRole = async (prefix) => {
  let role = await Role.findOne({ prefix });
  if (!role) {
    const title = `${prefix.charAt(0).toUpperCase()}${prefix.slice(1)}`;
    role = await Role.create({ title, prefix, status: 1 });
  }
  return role;
};

// Google OAuth Strategy
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  passport.use(
    new GoogleStrategy(
      {
        clientID: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        callbackURL: process.env.GOOGLE_CALLBACK_URL || 'http://localhost:5000/api/auth/google/callback',
      },
      async (accessToken, refreshToken, profile, done) => {
        try {
          const googleAvatar =
            (profile.photos && profile.photos[0] && profile.photos[0].value) ||
            (profile._json && profile._json.picture) ||
            null;

          let user = await User.findOne({ googleId: profile.id });

          if (user) {
            if (googleAvatar && user.avatar !== googleAvatar) {
              user.avatar = googleAvatar;
              await user.save();
            }
            return done(null, user);
          }

          // Check if email exists
          const userEmail = profile.emails && profile.emails[0] ? profile.emails[0].value : null;
          if (userEmail) {
            user = await User.findOne({ email: userEmail });
          }

          if (!user) {
            const buyerRole = await getOrCreateRole('buyer');
            user = await User.create({
              user_id: new mongoose.Types.ObjectId().toString(),
              googleId: profile.id,
              name: profile.displayName,
              email: userEmail,
              avatar: googleAvatar,
              is_verified: true,
              provider: 'google',
              role_id: buyerRole._id,
            });
          } else {
            // Link Google account to existing user
            user.googleId = profile.id;
            user.provider = 'google';
            if (googleAvatar) {
              user.avatar = googleAvatar;
            }
            await user.save();
          }

          return done(null, user);
        } catch (error) {
          return done(error);
        }
      }
    )
  );
}

// Facebook OAuth Strategy
if (process.env.FACEBOOK_APP_ID && process.env.FACEBOOK_APP_SECRET) {
  passport.use(
    new FacebookStrategy(
      {
        clientID: process.env.FACEBOOK_APP_ID,
        clientSecret: process.env.FACEBOOK_APP_SECRET,
        callbackURL: process.env.FACEBOOK_CALLBACK_URL || 'http://localhost:5000/api/auth/facebook/callback',
        profileFields: ['id', 'displayName', 'photos'],
      },
      async (accessToken, refreshToken, profile, done) => {
        try {
          const facebookAvatar = profile.photos && profile.photos[0] ? profile.photos[0].value : null;
          let user = await User.findOne({ facebookId: profile.id });

          if (user) {
            if (facebookAvatar && user.avatar !== facebookAvatar) {
              user.avatar = facebookAvatar;
              await user.save();
            }
            return done(null, user);
          }

          // Check if email exists
          const email = profile.emails && profile.emails[0] ? profile.emails[0].value : null;
          if (email) {
            user = await User.findOne({ email });
          }

          if (!user) {
            const buyerRole = await getOrCreateRole('buyer');
            user = await User.create({
              user_id: new mongoose.Types.ObjectId().toString(),
              facebookId: profile.id,
              name: profile.displayName,
              email: email || `${profile.id}@facebook.resellia.local`,
              avatar: facebookAvatar,
              is_verified: email ? true : false,
              provider: 'facebook',
              role_id: buyerRole._id,
            });
          } else {
            // Link Facebook account to existing user
            user.facebookId = profile.id;
            user.provider = 'facebook';
            if (facebookAvatar) {
              user.avatar = facebookAvatar;
            }
            await user.save();
          }

          return done(null, user);
        } catch (error) {
          return done(error);
        }
      }
    )
  );
}

// GitHub OAuth Strategy
if (process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET) {
  passport.use(
    new GitHubStrategy(
      {
        clientID: process.env.GITHUB_CLIENT_ID,
        clientSecret: process.env.GITHUB_CLIENT_SECRET,
        callbackURL: process.env.GITHUB_CALLBACK_URL || 'http://localhost:5000/api/auth/github/callback',
      },
      async (accessToken, refreshToken, profile, done) => {
        try {
          const githubAvatar = (profile.photos && profile.photos[0] ? profile.photos[0].value : null) || (profile._json && profile._json.avatar_url ? profile._json.avatar_url : null);
          let user = await User.findOne({ githubId: profile.id });

          if (user) {
            if (githubAvatar && user.avatar !== githubAvatar) {
              user.avatar = githubAvatar;
              await user.save();
            }
            return done(null, user);
          }

          // Check if email exists
          const email = profile.emails && profile.emails[0] ? profile.emails[0].value : null;
          if (email) {
            user = await User.findOne({ email });
          }

          if (!user) {
            const buyerRole = await getOrCreateRole('buyer');
            user = await User.create({
              user_id: new mongoose.Types.ObjectId().toString(),
              githubId: profile.id,
              name: profile.displayName || profile.username,
              email: email || `${profile.username}@github.resellia.local`,
              avatar: githubAvatar,
              is_verified: email ? true : false,
              provider: 'github',
              role_id: buyerRole._id,
            });
          } else {
            // Link GitHub account to existing user
            user.githubId = profile.id;
            user.provider = 'github';
            if (githubAvatar) {
              user.avatar = githubAvatar;
            }
            await user.save();
          }

          return done(null, user);
        } catch (error) {
          return done(error);
        }
      }
    )
  );
}

passport.serializeUser((user, done) => {
  done(null, user._id);
});

passport.deserializeUser(async (id, done) => {
  try {
    const user = await User.findById(id).populate('role_id');
    done(null, user);
  } catch (error) {
    done(error);
  }
});

module.exports = passport;
