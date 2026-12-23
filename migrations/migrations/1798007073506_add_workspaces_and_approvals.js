/**
 * Agency workspaces, members/invites, and public client approval requests.
 */

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.up = (pgm) => {
  pgm.createTable('workspaces', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    name: { type: 'text', notNull: true },
    owner_id: {
      type: 'uuid',
      notNull: true,
      references: '"users"',
      onDelete: 'CASCADE',
    },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  })
  pgm.createIndex('workspaces', 'owner_id')

  pgm.createTable('workspace_members', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    workspace_id: {
      type: 'uuid',
      notNull: true,
      references: '"workspaces"',
      onDelete: 'CASCADE',
    },
    user_id: {
      type: 'uuid',
      notNull: true,
      references: '"users"',
      onDelete: 'CASCADE',
    },
    role: { type: 'text', notNull: true, default: 'editor' }, // owner | admin | editor | viewer
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  })
  pgm.addConstraint('workspace_members', 'workspace_members_workspace_user_key', {
    unique: ['workspace_id', 'user_id'],
  })
  pgm.createIndex('workspace_members', 'user_id')

  pgm.createTable('workspace_invites', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    workspace_id: {
      type: 'uuid',
      notNull: true,
      references: '"workspaces"',
      onDelete: 'CASCADE',
    },
    email: { type: 'text', notNull: true },
    role: { type: 'text', notNull: true, default: 'editor' },
    token: { type: 'text', notNull: true, unique: true },
    status: { type: 'text', notNull: true, default: 'pending' }, // pending | accepted | revoked
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    expires_at: { type: 'timestamptz', notNull: true },
  })
  pgm.createIndex('workspace_invites', 'workspace_id')

  pgm.createTable('approval_requests', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    creator_id: {
      type: 'uuid',
      notNull: true,
      references: '"users"',
      onDelete: 'CASCADE',
    },
    workspace_id: {
      type: 'uuid',
      references: '"workspaces"',
      onDelete: 'SET NULL',
    },
    resource_type: { type: 'text', notNull: true }, // post | plan
    resource_id: { type: 'uuid', notNull: true },
    title: { type: 'text', notNull: true },
    caption: { type: 'text' },
    platform: { type: 'text' },
    scheduled_at: { type: 'timestamptz' },
    status: { type: 'text', notNull: true, default: 'pending' }, // pending | approved | changes_requested
    token: { type: 'text', notNull: true, unique: true },
    feedback: { type: 'text' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    responded_at: { type: 'timestamptz' },
  })
  pgm.createIndex('approval_requests', ['creator_id', 'created_at'])
}

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.down = (pgm) => {
  pgm.dropTable('approval_requests')
  pgm.dropTable('workspace_invites')
  pgm.dropTable('workspace_members')
  pgm.dropTable('workspaces')
}
