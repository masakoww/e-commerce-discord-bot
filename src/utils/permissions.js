// ─────────────────────────────────────────────────────────────────
// permissions.js — Role-level authorization: owner > manager > staff
// Backward compatible: old isStaff/isAdmin still work.
// ─────────────────────────────────────────────────────────────────

const ROLE_LEVELS = {
  EVERYONE: 0,
  STAFF: 1,
  MANAGER: 2,
  OWNER: 3,
};

/**
 * Check if member has Administrator permission.
 */
function isAdmin(member) {
  if (!member) return false;
  return member.permissions.has('Administrator');
}

/**
 * Check if member is Staff (has any staff role, or is manager/owner/admin).
 */
function isStaff(member, staffRoleIds) {
  if (!member) return false;
  if (isAdmin(member)) return true;
  if (isOwner(member)) return true;
  if (isManager(member)) return true;
  if (!staffRoleIds || !Array.isArray(staffRoleIds)) return false;
  return staffRoleIds.some(roleId => member.roles.cache.has(roleId));
}

/**
 * Check if member is Manager (has any manager role, or is owner/admin).
 */
function isManager(member, managerRoleIds) {
  if (!member) return false;
  if (isAdmin(member)) return true;
  if (isOwner(member)) return true;
  if (!managerRoleIds || !Array.isArray(managerRoleIds)) return false;
  return managerRoleIds.some(roleId => member.roles.cache.has(roleId));
}

/**
 * Check if member is an Owner (user ID in owner list, or has Administrator).
 */
function isOwner(member, ownerIds) {
  if (!member) return false;
  if (isAdmin(member)) return true;
  if (!ownerIds || !Array.isArray(ownerIds)) return false;
  return ownerIds.includes(member.user?.id || member.id);
}

/**
 * Get the highest role level for a member.
 * Returns: ROLE_LEVELS value (0-3)
 */
function getRoleLevel(member, settings) {
  if (!member) return ROLE_LEVELS.EVERYONE;
  if (isAdmin(member)) return ROLE_LEVELS.OWNER;

  const ownerIds = settings?.owner_ids || [];
  if (ownerIds.includes(member.user?.id || member.id)) return ROLE_LEVELS.OWNER;

  const managerRoleIds = settings?.manager_role_ids || [];
  if (managerRoleIds.some(roleId => member.roles.cache.has(roleId))) return ROLE_LEVELS.MANAGER;

  const staffRoleIds = settings?.staff_role_ids || [];
  if (staffRoleIds.some(roleId => member.roles.cache.has(roleId))) return ROLE_LEVELS.STAFF;

  return ROLE_LEVELS.EVERYONE;
}

/**
 * Get role level name.
 */
function getRoleLevelName(level) {
  const names = {
    [ROLE_LEVELS.EVERYONE]: 'everyone',
    [ROLE_LEVELS.STAFF]: 'staff',
    [ROLE_LEVELS.MANAGER]: 'manager',
    [ROLE_LEVELS.OWNER]: 'owner',
  };
  return names[level] || 'everyone';
}

/**
 * Check if member meets the minimum required role level.
 */
function hasMinLevel(member, settings, requiredLevel) {
  return getRoleLevel(member, settings) >= requiredLevel;
}

module.exports = {
  ROLE_LEVELS,
  isAdmin,
  isStaff,
  isManager,
  isOwner,
  getRoleLevel,
  getRoleLevelName,
  hasMinLevel,
};
