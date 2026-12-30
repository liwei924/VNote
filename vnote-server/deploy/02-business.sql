CREATE TABLE vn_task (
  org_id BIGINT NOT NULL COMMENT '私人空间 ID',
  entry_id VARCHAR(64) NOT NULL COMMENT '空间内唯一条目标识',
  revision BIGINT NOT NULL COMMENT '最后修改时的同步版本',
  content LONGTEXT COMMENT 'tasks 业务内容，删除后置空',
  create_time DATETIME(3) NOT NULL COMMENT '创建时间 UTC',
  create_user_id BIGINT NOT NULL COMMENT '创建人',
  update_time DATETIME(3) NOT NULL COMMENT '更新时间 UTC',
  update_user_id BIGINT NOT NULL COMMENT '修改人',
  delete_flag TINYINT NOT NULL DEFAULT 0 COMMENT '同步删除标记',
  PRIMARY KEY (org_id,entry_id),
  INDEX idx_tasks_changes (org_id,revision)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE vn_note (
  org_id BIGINT NOT NULL COMMENT '私人空间 ID',
  entry_id VARCHAR(64) NOT NULL COMMENT '空间内唯一条目标识',
  revision BIGINT NOT NULL COMMENT '最后修改时的同步版本',
  content LONGTEXT COMMENT 'notes 业务内容，删除后置空',
  create_time DATETIME(3) NOT NULL COMMENT '创建时间 UTC',
  create_user_id BIGINT NOT NULL COMMENT '创建人',
  update_time DATETIME(3) NOT NULL COMMENT '更新时间 UTC',
  update_user_id BIGINT NOT NULL COMMENT '修改人',
  delete_flag TINYINT NOT NULL DEFAULT 0 COMMENT '同步删除标记',
  PRIMARY KEY (org_id,entry_id),
  INDEX idx_notes_changes (org_id,revision)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE vn_daily_report (
  org_id BIGINT NOT NULL COMMENT '私人空间 ID',
  entry_id VARCHAR(64) NOT NULL COMMENT '空间内唯一条目标识',
  revision BIGINT NOT NULL COMMENT '最后修改时的同步版本',
  content LONGTEXT COMMENT 'reports 业务内容，删除后置空',
  create_time DATETIME(3) NOT NULL COMMENT '创建时间 UTC',
  create_user_id BIGINT NOT NULL COMMENT '创建人',
  update_time DATETIME(3) NOT NULL COMMENT '更新时间 UTC',
  update_user_id BIGINT NOT NULL COMMENT '修改人',
  delete_flag TINYINT NOT NULL DEFAULT 0 COMMENT '同步删除标记',
  PRIMARY KEY (org_id,entry_id),
  INDEX idx_reports_changes (org_id,revision)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE vn_release (
  org_id BIGINT NOT NULL COMMENT '私人空间 ID',
  entry_id VARCHAR(64) NOT NULL COMMENT '空间内唯一条目标识',
  revision BIGINT NOT NULL COMMENT '最后修改时的同步版本',
  content LONGTEXT COMMENT 'releases 业务内容，删除后置空',
  create_time DATETIME(3) NOT NULL COMMENT '创建时间 UTC',
  create_user_id BIGINT NOT NULL COMMENT '创建人',
  update_time DATETIME(3) NOT NULL COMMENT '更新时间 UTC',
  update_user_id BIGINT NOT NULL COMMENT '修改人',
  delete_flag TINYINT NOT NULL DEFAULT 0 COMMENT '同步删除标记',
  PRIMARY KEY (org_id,entry_id),
  INDEX idx_releases_changes (org_id,revision)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE vn_user_setting (
  org_id BIGINT NOT NULL COMMENT '私人空间 ID',
  entry_id VARCHAR(64) NOT NULL COMMENT '空间内唯一条目标识',
  revision BIGINT NOT NULL COMMENT '最后修改时的同步版本',
  content LONGTEXT COMMENT 'settings 业务内容，删除后置空',
  create_time DATETIME(3) NOT NULL COMMENT '创建时间 UTC',
  create_user_id BIGINT NOT NULL COMMENT '创建人',
  update_time DATETIME(3) NOT NULL COMMENT '更新时间 UTC',
  update_user_id BIGINT NOT NULL COMMENT '修改人',
  delete_flag TINYINT NOT NULL DEFAULT 0 COMMENT '同步删除标记',
  PRIMARY KEY (org_id,entry_id),
  INDEX idx_settings_changes (org_id,revision)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
