-- 仅供首次安装的空库使用。由 MySQL 官方容器初始化进程执行。
CREATE TABLE vn_account (
  id BIGINT NOT NULL PRIMARY KEY COMMENT '用户 ID',
  account_key CHAR(64) NOT NULL UNIQUE COMMENT '规范邮箱 SHA-256 十六进制摘要',
  salt VARCHAR(128) NOT NULL COMMENT '随机盐',
  password_hash VARCHAR(256) NOT NULL COMMENT '口令派生值',
  org_id BIGINT NOT NULL COMMENT '私人空间 ID',
  create_time DATETIME(3) NOT NULL COMMENT '创建时间 UTC',
  create_user_id BIGINT NOT NULL COMMENT '创建人',
  update_time DATETIME(3) NOT NULL COMMENT '更新时间 UTC',
  update_user_id BIGINT NOT NULL COMMENT '更新人',
  delete_flag TINYINT NOT NULL DEFAULT 0 COMMENT '逻辑删除标记'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE vn_snapshot (
  id BIGINT NOT NULL PRIMARY KEY COMMENT '用户 ID',
  revision BIGINT NOT NULL COMMENT '账号内递增的版本',
  payload LONGTEXT COMMENT '当前完整 JSON 快照',
  previous_payload LONGTEXT COMMENT '上一版 JSON 快照',
  org_id BIGINT NOT NULL COMMENT '私人空间 ID',
  create_time DATETIME(3) NOT NULL COMMENT '创建时间 UTC',
  create_user_id BIGINT NOT NULL COMMENT '创建人',
  update_time DATETIME(3) NOT NULL COMMENT '更新时间 UTC',
  update_user_id BIGINT NOT NULL COMMENT '更新人',
  delete_flag TINYINT NOT NULL DEFAULT 0 COMMENT '逻辑删除标记',
  CONSTRAINT fk_snapshot_user FOREIGN KEY (id) REFERENCES vn_account(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
