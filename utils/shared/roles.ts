/**
 * 角色判定（前后端共用）。
 *
 * Better-Auth 的 `role` 是字符串字段，当前仅 admin / user 两种取值；按完整值精确判断，
 * 不使用 `includes('admin')`，避免 `not-admin` / `superadmin` 被误判。
 */
export function isAdminRole(role?: string | null): boolean {
    return role === 'admin'
}
