/**
 * Index approval requests by resource so the publishing gate can cheaply
 * check the latest approval state for a post.
 */

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.up = (pgm) => {
  pgm.createIndex('approval_requests', ['resource_type', 'resource_id'], {
    name: 'approval_requests_resource_idx',
  })
}

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.down = (pgm) => {
  pgm.dropIndex('approval_requests', ['resource_type', 'resource_id'], {
    name: 'approval_requests_resource_idx',
  })
}
