const test = require("node:test");
const assert = require("node:assert/strict");
require("ts-node/register");

const { canDeleteUserAccount } = require("../src/lib/deleteAccount.ts");
const { adminArea, roleCanAccess } = require("../src/lib/adminAccess.ts");

test("member can delete their own account when owning no gyms", () => {
  const result = canDeleteUserAccount({
    targetUserId: "user-1",
    targetRole: "MEMBER",
    requesterId: "user-1",
    requesterRole: "MEMBER",
    ownedGymsCount: 0,
  });
  assert.deepEqual(result, { ok: true });
});

test("member cannot delete another user account", () => {
  const result = canDeleteUserAccount({
    targetUserId: "user-2",
    targetRole: "MEMBER",
    requesterId: "user-1",
    requesterRole: "MEMBER",
    ownedGymsCount: 0,
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 403);
});

test("admin can delete a member or gym owner with zero gyms", () => {
  const memberRes = canDeleteUserAccount({
    targetUserId: "user-2",
    targetRole: "MEMBER",
    requesterId: "admin-1",
    requesterRole: "ADMIN",
    ownedGymsCount: 0,
  });
  assert.deepEqual(memberRes, { ok: true });

  const ownerRes = canDeleteUserAccount({
    targetUserId: "owner-1",
    targetRole: "GYM_OWNER",
    requesterId: "admin-1",
    requesterRole: "ADMIN",
    ownedGymsCount: 0,
  });
  assert.deepEqual(ownerRes, { ok: true });
});

test("rejects deleting ADMIN accounts and self-deleting admin", () => {
  const selfAdmin = canDeleteUserAccount({
    targetUserId: "admin-1",
    targetRole: "ADMIN",
    requesterId: "admin-1",
    requesterRole: "ADMIN",
    ownedGymsCount: 0,
  });
  assert.equal(selfAdmin.ok, false);
  assert.equal(selfAdmin.status, 403);

  const otherAdmin = canDeleteUserAccount({
    targetUserId: "admin-2",
    targetRole: "ADMIN",
    requesterId: "admin-1",
    requesterRole: "ADMIN",
    ownedGymsCount: 0,
  });
  assert.equal(otherAdmin.ok, false);
  assert.equal(otherAdmin.status, 403);
});

test("rejects deleting an account that still owns gyms", () => {
  const result = canDeleteUserAccount({
    targetUserId: "owner-1",
    targetRole: "GYM_OWNER",
    requesterId: "admin-1",
    requesterRole: "ADMIN",
    ownedGymsCount: 2,
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 400);
});

test("admin access limits DELETE /api/admin/users/:id to founders and ops managers", () => {
  assert.equal(adminArea("/api/admin/users/user-123", "DELETE"), "users-write");
  assert.equal(roleCanAccess("FOUNDER", "/api/admin/users/user-123", "DELETE"), true);
  assert.equal(roleCanAccess("OPS_MANAGER", "/api/admin/users/user-123", "DELETE"), true);
  assert.equal(roleCanAccess("SUPPORT_AGENT", "/api/admin/users/user-123", "DELETE"), false);
  assert.equal(roleCanAccess("SALES_REP", "/api/admin/users/user-123", "DELETE"), false);
});
