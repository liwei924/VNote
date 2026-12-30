package app.vnote;

import org.apache.ibatis.annotations.*;
import java.time.Instant;

/** 仅在数据库模式由 MyBatis-Plus 扫描。注册和版本交换都显式指定字段。 */
@Mapper
interface StorageMapper {
    /** 启动时校验两张表，避免未初始化时接受注册。 */
    @Select("""
        SELECT a.salt,a.password_hash,s.revision,s.payload,s.previous_payload
        FROM vn_account a JOIN vn_snapshot s ON a.id=s.id WHERE 1=0
        """)
    String checkSchema();

    /** 查询密码验证所需的最少字段。 */
    @Select("SELECT salt,password_hash AS hash FROM vn_account WHERE account_key=#{key} AND delete_flag=0")
    Credential credentials(@Param("key") String key);

    /** 首期一个账号拥有一个私人空间，组织 ID 等于用户 ID。 */
    @Insert("""
        INSERT INTO vn_account(id,account_key,salt,password_hash,org_id,create_time,create_user_id,update_time,update_user_id,delete_flag)
        VALUES(#{id},#{key},#{cred.salt},#{cred.hash},#{id},#{now},#{id},#{now},#{id},0)
        """)
    int register(@Param("id") long id,@Param("key") String key,@Param("cred") Credential cred,@Param("now") Instant now);

    /** 与账号在同一个事务内初始化空版本。 */
    @Insert("""
        INSERT INTO vn_snapshot(id,revision,org_id,create_time,create_user_id,update_time,update_user_id,delete_flag)
        VALUES(#{id},0,#{id},#{now},#{id},#{now},#{id},0)
        """)
    int initialize(@Param("id") long id,@Param("now") Instant now);

    /** 仅同步版本号时跳过正文及上一版。 */
    @Select("""
        SELECT s.id,s.revision FROM vn_snapshot s JOIN vn_account a ON a.id=s.id
        WHERE a.account_key=#{key} AND a.delete_flag=0 AND s.delete_flag=0
        """)
    SyncHead head(@Param("key") String key);

    /** 大字段只在读取快照时加载。 */
    @Select("""
        SELECT s.revision,s.update_time,s.payload FROM vn_snapshot s JOIN vn_account a ON a.id=s.id
        WHERE a.account_key=#{key} AND a.delete_flag=0 AND s.delete_flag=0
        """)
    StoredSnapshot latest(@Param("key") String key);

    /** 单表更新按从左到右的顺序保留旧内容，版本条件阻止多设备相互覆盖。 */
    @Update("""
        UPDATE vn_snapshot SET previous_payload=payload,payload=#{payload},revision=revision+1,
            update_time=#{now},update_user_id=id
        WHERE id=(SELECT id FROM vn_account WHERE account_key=#{key} AND delete_flag=0)
          AND revision=#{revision} AND delete_flag=0
        """)
    int advance(@Param("key") String key,@Param("revision") long revision,
                @Param("payload") String payload,@Param("now") Instant now);
}

record StoredSnapshot(long revision,Instant updated,String payload) {}
record SyncHead(long id,long revision) {}
