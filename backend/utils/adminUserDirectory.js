function normalizeRole(role, rolePrefixById) {
  if (role && typeof role === 'object') {
    const directRole = role.prefix || role.role || role.name;
    if (directRole) return normalizeRole(directRole, rolePrefixById);
  }

  const value = String(role || '').trim().toLowerCase();
  return String(rolePrefixById?.get(value) || value).trim().toLowerCase();
}

function getPrimaryRole(user, rolePrefixById) {
  return normalizeRole(user?.role_id?.prefix || user?.role, rolePrefixById);
}

function getAdditionalRoles(user, rolePrefixById) {
  return new Set(Array.isArray(user?.roles) ? user.roles.map((role) => normalizeRole(role, rolePrefixById)) : []);
}

function buildRolePrefixMap(roles) {
  return new Map((Array.isArray(roles) ? roles : [])
    .filter((role) => role?._id && role?.prefix)
    .map((role) => [String(role._id).toLowerCase(), normalizeRole(role.prefix)]));
}

function isTestUserRecord(user) {
  const email = String(user?.email || '').toLowerCase();
  const name = String(user?.name || '').trim();
  return email.includes('@example.com') || /^Test (Buyer|Seller)/i.test(name);
}

function isVisibleAdminUser(user, rolePrefixById) {
  return Boolean(user?.role_id) && getPrimaryRole(user, rolePrefixById) !== 'admin' && !isTestUserRecord(user);
}

function getUniqueUserId(user) {
  const id = user?._id || user?.id || user?.user_id;
  return id === undefined || id === null ? '' : String(id);
}

function getAdminUserDirectory(users, rolePrefixById) {
  const uniqueUsers = new Map();
  users.filter((user) => isVisibleAdminUser(user, rolePrefixById)).forEach((user) => {
    const id = getUniqueUserId(user);
    if (!id) return;
    const existingUser = uniqueUsers.get(id);
    if (!existingUser) {
      uniqueUsers.set(id, user);
      return;
    }

    const roles = new Set([
      ...getAdditionalRoles(existingUser, rolePrefixById),
      ...getAdditionalRoles(user, rolePrefixById),
      getPrimaryRole(existingUser, rolePrefixById),
      getPrimaryRole(user, rolePrefixById),
    ].filter(Boolean));
    uniqueUsers.set(id, { ...existingUser, roles: Array.from(roles) });
  });
  return Array.from(uniqueUsers.values());
}

function hasBuyerAccess(user, rolePrefixById) {
  const primaryRole = getPrimaryRole(user, rolePrefixById);
  const roles = getAdditionalRoles(user, rolePrefixById);
  return !roles.has('admin')
    && (primaryRole === 'buyer' || primaryRole === 'user' || roles.has('buyer') || roles.has('user'));
}

function hasSellerAccess(user, rolePrefixById) {
  return getPrimaryRole(user, rolePrefixById) === 'seller' || getAdditionalRoles(user, rolePrefixById).has('seller');
}

function getAdminSellerDirectory(users, rolePrefixById) {
  return getAdminUserDirectory(users, rolePrefixById).filter((user) => hasSellerAccess(user, rolePrefixById));
}

function getAdminBuyerDirectory(users, rolePrefixById) {
  return getAdminUserDirectory(users, rolePrefixById).filter((user) => hasBuyerAccess(user, rolePrefixById));
}

function buildAdminUserCounts(users, rolePrefixById) {
  const directoryUsers = getAdminUserDirectory(users, rolePrefixById);
  const countUnique = (records) => new Set(records.map(getUniqueUserId).filter(Boolean)).size;
  const total = countUnique(directoryUsers);
  const buyers = countUnique(directoryUsers.filter((user) => hasBuyerAccess(user, rolePrefixById)));
  const sellers = countUnique(directoryUsers.filter((user) => hasSellerAccess(user, rolePrefixById)));
  return {
    total,
    buyers,
    sellers,
    buyerPercentage: total > 0 ? Math.round((buyers / total) * 100) : 0,
    sellerPercentage: total > 0 ? Math.round((sellers / total) * 100) : 0,
  };
}

module.exports = {
  buildAdminUserCounts,
  getAdminUserDirectory,
  getAdminSellerDirectory,
  getAdminBuyerDirectory,
  buildRolePrefixMap,
  isTestUserRecord,
};
