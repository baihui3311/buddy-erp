// 会话与权限：Bearer 会话（Session 表）+ Effect 最小值裁决
import { newToken, nowIso, fail } from './util.mjs'

const SESSION_TTL_MS = 30 * 60 * 1000 // 1800s，与原版一致

export function createSession(db, userId) {
  const token = 'dsh_' + newToken()
  db.prepare('INSERT INTO Session(Token,UserId,CreatedAt,ExpiresAt) VALUES(?,?,?,?)')
    .run(token, userId, nowIso(), new Date(Date.now() + SESSION_TTL_MS).toISOString())
  return token
}

export function resolveToken(db, authHeader) {
  const m = /^Bearer\s+(.+)$/i.exec(String(authHeader ?? ''))
  if (!m) return null
  const row = db.prepare('SELECT UserId, ExpiresAt FROM Session WHERE Token=?').get(m[1])
  if (!row) return null
  if (new Date(row.ExpiresAt).getTime() < Date.now()) {
    db.prepare('DELETE FROM Session WHERE Token=?').run(m[1])
    return null
  }
  return { userId: row.UserId, token: m[1] }
}

export function dropSession(db, token) {
  if (token) db.prepare('DELETE FROM Session WHERE Token=?').run(token)
}

// Effect：Deny=0 < Allow=1 < Visible=2，同码多源取最小值
export function permissionSet(db, userId) {
  const rows = db.prepare(`
    SELECT Code, MIN(Effect) AS Effect FROM (
      SELECT rp.Code AS Code, rp.Effect AS Effect FROM UserRole ur
        JOIN RolePermission rp ON rp.RoleId = ur.RoleId WHERE ur.UserId = ?
      UNION ALL
      SELECT up.Code, up.Effect FROM UserPermission up
        WHERE up.UserId = ? AND (up.ExpiresAt IS NULL OR up.ExpiresAt > ?)
    ) GROUP BY Code`).all(userId, userId, nowIso())
  const set = new Map()
  for (const r of rows) set.set(r.Code, r.Effect)
  return set
}

export function hasPerm(perms, code) {
  if (!code) return true
  const e = perms.get(code)
  return e !== undefined && e >= 1
}

export function requirePerm(perms, code) {
  if (!hasPerm(perms, code)) {
    throw fail(403, 'PERM_DENIED', `缺少权限 ${code}`, `Missing permission ${code}`)
  }
}

export function canSeeCost(perms) {
  const e = perms.get('field:BillLine.CostAmount')
  return e !== undefined && e >= 1
}

export function rolesOf(db, userId) {
  return db.prepare(`SELECT r.Code, r.Name FROM UserRole ur JOIN Role r ON r.Id = ur.RoleId WHERE ur.UserId=?`).all(userId)
}

export function getUser(db, userId) {
  return db.prepare('SELECT Id, UserName, DisplayName, IsActive, PermVersion, LastLoginAt FROM UserAccount WHERE Id=?').get(userId)
}
