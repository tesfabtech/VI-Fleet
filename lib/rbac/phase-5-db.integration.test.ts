import assert from "node:assert/strict";
import test from "node:test";

/**
 * Executable PostgreSQL integration tests for Issue #81 Phase 5 DB-level enforcement.
 *
 * SAFETY: This suite ONLY runs when TEST_DATABASE_URL is explicitly set to a
 * disposable PostgreSQL database with all migrations applied. It never connects
 * to DATABASE_URL (your development/production database).
 *
 * To run against a disposable staging/CI database:
 *   TEST_DATABASE_URL="postgresql://..." node --import tsx --import ./scripts/test-server-only-shim.mts --test lib/rbac/phase-5-db.integration.test.ts
 */

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

async function expectDbRejection(
  client: { query: (text: string, values?: unknown[]) => Promise<unknown> },
  savepointName: string,
  fn: () => Promise<unknown>,
  expectedError: RegExp,
): Promise<void> {
  await client.query(`SAVEPOINT ${savepointName}`);
  try {
    await assert.rejects(fn, expectedError);
  } finally {
    await client.query(`ROLLBACK TO SAVEPOINT ${savepointName}`);
    await client.query(`RELEASE SAVEPOINT ${savepointName}`);
  }
}

test(
  "PostgreSQL integration: override trigger, policy enforcement, sync safety, and append-only audit",
  { skip: !TEST_DATABASE_URL && "TEST_DATABASE_URL not set; skipping live PostgreSQL integration test" },
  async () => {
    const pg = await import("pg");
    const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL });
    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      // 1. Verify exact seeded policy counts (41 protected / 107 customizable)
      const policyCounts = await client.query<{
        protected_count: string;
        customizable_count: string;
        default_count: string;
      }>(`
        SELECT
          COUNT(*) FILTER (WHERE is_default = TRUE AND is_customizable = FALSE)::text AS protected_count,
          COUNT(*) FILTER (WHERE is_customizable = TRUE)::text AS customizable_count,
          COUNT(*) FILTER (WHERE is_default = TRUE)::text AS default_count
        FROM built_in_role_permission_policies
      `);
      assert.equal(policyCounts.rows[0].default_count, "145");
      assert.equal(policyCounts.rows[0].protected_count, "41");
      assert.equal(policyCounts.rows[0].customizable_count, "107");

      // 2. Verify policy & default tables reject INSERT, UPDATE, and DELETE when setting is absent
      const permsRes = await client.query<{ id: string; code: string }>(
        `SELECT id, code FROM permissions`,
      );
      const permByCode = new Map(permsRes.rows.map((p) => [p.code, p.id]));

      await client.query("RESET vifleet.allow_canonical_baseline_change");
      await expectDbRejection(
        client,
        "sp_policy_insert_unset",
        () =>
          client.query(
            `INSERT INTO built_in_role_permission_policies (id, role_slug, permission_id, is_default, is_customizable, created_at)
             VALUES (gen_random_uuid(), 'driver', $1::uuid, FALSE, TRUE, NOW())`,
            [permByCode.get("org:archive:view")!],
          ),
        /cannot be modified outside a controlled migration/i,
      );
      await expectDbRejection(
        client,
        "sp_policy_update_unset",
        () => client.query("UPDATE built_in_role_permission_policies SET is_customizable = FALSE WHERE role_slug = 'driver'"),
        /cannot be modified outside a controlled migration/i,
      );
      await expectDbRejection(
        client,
        "sp_policy_delete_unset",
        () => client.query("DELETE FROM built_in_role_permission_policies WHERE role_slug = 'driver'"),
        /cannot be modified outside a controlled migration/i,
      );
      await expectDbRejection(
        client,
        "sp_default_delete_unset",
        () => client.query("DELETE FROM built_in_role_default_permissions WHERE role_slug = 'driver'"),
        /cannot be deleted outside a controlled migration/i,
      );

      // 2b. Verify INSERT, UPDATE, and DELETE are rejected when setting is explicitly 'off'
      await client.query("SET LOCAL vifleet.allow_canonical_baseline_change = 'off'");
      await expectDbRejection(
        client,
        "sp_policy_insert_off",
        () =>
          client.query(
            `INSERT INTO built_in_role_permission_policies (id, role_slug, permission_id, is_default, is_customizable, created_at)
             VALUES (gen_random_uuid(), 'driver', $1::uuid, FALSE, TRUE, NOW())`,
            [permByCode.get("org:archive:view")!],
          ),
        /cannot be modified outside a controlled migration/i,
      );
      await expectDbRejection(
        client,
        "sp_policy_update_off",
        () => client.query("UPDATE built_in_role_permission_policies SET is_customizable = FALSE WHERE role_slug = 'driver'"),
        /cannot be modified outside a controlled migration/i,
      );
      await expectDbRejection(
        client,
        "sp_policy_delete_off",
        () => client.query("DELETE FROM built_in_role_permission_policies WHERE role_slug = 'driver'"),
        /cannot be modified outside a controlled migration/i,
      );
      await client.query("RESET vifleet.allow_canonical_baseline_change");

      // 2c. Verify controlled migration flag allows intended policy write while still blocking platform-only
      await client.query("SAVEPOINT sp_controlled_policy_write");
      await client.query("SET LOCAL vifleet.allow_canonical_baseline_change = 'on'");
      await client.query(
        `INSERT INTO built_in_role_permission_policies (id, role_slug, permission_id, is_default, is_customizable, created_at)
         VALUES (gen_random_uuid(), 'driver', $1::uuid, FALSE, TRUE, NOW())`,
        [permByCode.get("org:archive:view")!],
      );
      await expectDbRejection(
        client,
        "sp_policy_platform_blocked",
        () =>
          client.query(
            `INSERT INTO built_in_role_permission_policies (id, role_slug, permission_id, is_default, is_customizable, created_at)
             VALUES (gen_random_uuid(), 'driver', $1::uuid, FALSE, TRUE, NOW())`,
            [permByCode.get("platform:organizations:manage")!],
          ),
        /Platform-only permissions cannot be added/i,
      );
      await client.query("ROLLBACK TO SAVEPOINT sp_controlled_policy_write");
      await client.query("RELEASE SAVEPOINT sp_controlled_policy_write");

      // 3. Create disposable org and provision built-in roles
      const orgRes = await client.query<{ id: string }>(
        `INSERT INTO organizations (id, name, status, created_at, updated_at)
         VALUES (gen_random_uuid(), 'Phase 5 Test Org', 'ACTIVE', NOW(), NOW())
         RETURNING id`,
      );
      const orgId = orgRes.rows[0].id;
      await client.query("SELECT provision_organization_built_in_roles($1::uuid)", [orgId]);

      const rolesRes = await client.query<{ id: string; slug: string }>(
        `SELECT id, slug FROM organization_roles WHERE organization_id = $1::uuid AND role_type = 'BUILT_IN'`,
        [orgId],
      );
      const roleBySlug = new Map(rolesRes.rows.map((r) => [r.slug, r.id]));
      const orgAdminId = roleBySlug.get("org-admin")!;
      const viceOrgAdminId = roleBySlug.get("vice-org-admin")!;

      // 4. Protected permission REVOKE override rejected directly in DB
      await expectDbRejection(
        client,
        "sp_protected_override",
        () =>
          client.query(
            `INSERT INTO role_permission_overrides (id, organization_id, role_id, permission_id, action, created_at, updated_at)
             VALUES (gen_random_uuid(), $1::uuid, $2::uuid, $3::uuid, 'REVOKE', NOW(), NOW())`,
            [orgId, orgAdminId, permByCode.get("org:roles:manage")!],
          ),
        /Protected permission .* cannot be overridden/i,
      );

      // 5. Non-eligible GRANT override rejected directly in DB (e.g. trips:dispatch on org-admin)
      await expectDbRejection(
        client,
        "sp_ineligible_override",
        () =>
          client.query(
            `INSERT INTO role_permission_overrides (id, organization_id, role_id, permission_id, action, created_at, updated_at)
             VALUES (gen_random_uuid(), $1::uuid, $2::uuid, $3::uuid, 'GRANT', NOW(), NOW())`,
            [orgId, orgAdminId, permByCode.get("trips:dispatch")!],
          ),
        /is not eligible for built-in role/i,
      );

      // 6. Platform-only override rejected directly in DB
      await expectDbRejection(
        client,
        "sp_platform_override",
        () =>
          client.query(
            `INSERT INTO role_permission_overrides (id, organization_id, role_id, permission_id, action, created_at, updated_at)
             VALUES (gen_random_uuid(), $1::uuid, $2::uuid, $3::uuid, 'GRANT', NOW(), NOW())`,
            [orgId, orgAdminId, permByCode.get("platform:organizations:manage")!],
          ),
        /Platform-only permissions cannot be overridden/i,
      );

      // 7. Valid eligible default-off GRANT on vice-org-admin (org:archive:view) succeeds & syncs
      await client.query(
        `INSERT INTO role_permission_overrides (id, organization_id, role_id, permission_id, action, created_at, updated_at)
         VALUES (gen_random_uuid(), $1::uuid, $2::uuid, $3::uuid, 'GRANT', NOW(), NOW())`,
        [orgId, viceOrgAdminId, permByCode.get("org:archive:view")!],
      );
      await client.query("SELECT sync_built_in_role_effective_permissions($1::uuid, $2::uuid)", [
        orgId,
        viceOrgAdminId,
      ]);

      const checkGranted = await client.query<{ is_baseline: boolean }>(
        `SELECT is_baseline FROM role_permissions WHERE role_id = $1::uuid AND permission_id = $2::uuid`,
        [viceOrgAdminId, permByCode.get("org:archive:view")!],
      );
      assert.equal(checkGranted.rowCount, 1);
      assert.equal(checkGranted.rows[0].is_baseline, false);

      // 8. Append-only audit trigger rejects UPDATE and DELETE
      const auditRes = await client.query<{ id: string }>(
        `INSERT INTO role_permission_audit_events (id, organization_id, role_id, role_slug, permission_id, permission_code, action, previous_effective, new_effective, created_at)
         VALUES (gen_random_uuid(), $1::uuid, $2::uuid, 'vice-org-admin', $3::uuid, 'org:archive:view', 'GRANT', FALSE, TRUE, NOW())
         RETURNING id`,
        [orgId, viceOrgAdminId, permByCode.get("org:archive:view")!],
      );
      await expectDbRejection(
        client,
        "sp_audit_update",
        () => client.query(`UPDATE role_permission_audit_events SET action = 'REVOKE' WHERE id = $1::uuid`, [auditRes.rows[0].id]),
        /append-only/i,
      );
      await expectDbRejection(
        client,
        "sp_audit_delete",
        () => client.query(`DELETE FROM role_permission_audit_events WHERE id = $1::uuid`, [auditRes.rows[0].id]),
        /append-only/i,
      );

      await client.query("ROLLBACK");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
      await pool.end();
    }
  },
);
