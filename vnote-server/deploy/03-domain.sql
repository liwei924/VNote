ALTER TABLE vn_task ADD COLUMN title TEXT NULL;
ALTER TABLE vn_task ADD COLUMN category_id TINYINT NULL;
ALTER TABLE vn_task ADD COLUMN plan_day CHAR(10) NULL;
ALTER TABLE vn_task ADD COLUMN priority TINYINT NULL;
ALTER TABLE vn_task ADD COLUMN completed TINYINT NULL;
ALTER TABLE vn_task ADD COLUMN finished_day CHAR(10) NULL;
ALTER TABLE vn_task ADD COLUMN memo TEXT NULL;
ALTER TABLE vn_note ADD COLUMN title TEXT NULL;
ALTER TABLE vn_note ADD COLUMN category_id TINYINT NULL;
ALTER TABLE vn_note ADD COLUMN record_day CHAR(10) NULL;
ALTER TABLE vn_note ADD COLUMN plain_body LONGTEXT NULL;
ALTER TABLE vn_note ADD COLUMN rich_body LONGTEXT NULL;
ALTER TABLE vn_daily_report ADD COLUMN yesterday LONGTEXT NULL;
ALTER TABLE vn_daily_report ADD COLUMN today LONGTEXT NULL;
ALTER TABLE vn_release ADD COLUMN project_key CHAR(64) NULL;
ALTER TABLE vn_release ADD COLUMN version_no VARCHAR(128) NULL;
ALTER TABLE vn_release ADD COLUMN released_day CHAR(10) NULL;
ALTER TABLE vn_release ADD COLUMN impact TEXT NULL;
ALTER TABLE vn_release ADD COLUMN attention TEXT NULL;
ALTER TABLE vn_release ADD COLUMN memo TEXT NULL;
CREATE INDEX idx_task_day ON vn_task(org_id,plan_day,completed,priority);
CREATE INDEX idx_note_day ON vn_note(org_id,record_day,category_id);
CREATE UNIQUE INDEX uk_project_version ON vn_release(org_id,project_key,version_no);
CREATE TABLE vn_project (
  org_id BIGINT NOT NULL,
  project_key CHAR(64) NOT NULL,
  project_name TEXT NOT NULL,
  create_time DATETIME(3) NOT NULL COMMENT '创建时间 UTC',
  create_user_id BIGINT NOT NULL COMMENT '创建人',
  update_time DATETIME(3) NOT NULL COMMENT '更新时间 UTC',
  update_user_id BIGINT NOT NULL COMMENT '修改人',
  delete_flag TINYINT NOT NULL DEFAULT 0 COMMENT '删除标志',
  PRIMARY KEY(org_id,project_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE TABLE vn_release_detail (
  org_id BIGINT NOT NULL,
  release_id VARCHAR(64) NOT NULL,
  line_no INT NOT NULL,
  module_name TEXT NOT NULL,
  description LONGTEXT NOT NULL,
  create_time DATETIME(3) NOT NULL COMMENT '创建时间 UTC',
  create_user_id BIGINT NOT NULL COMMENT '创建人',
  update_time DATETIME(3) NOT NULL COMMENT '更新时间 UTC',
  update_user_id BIGINT NOT NULL COMMENT '修改人',
  delete_flag TINYINT NOT NULL DEFAULT 0 COMMENT '删除标志',
  PRIMARY KEY(org_id,release_id,line_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
