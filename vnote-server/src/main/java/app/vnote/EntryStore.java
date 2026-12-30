package app.vnote;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import java.io.IOException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;

/** 各业务表只保留最新状态和删除标记，客户端可跨多次提交追赶进度。 */
@Repository
@Profile("mysql")
class EntryStore {
    private static final Map<String,String> TABLES=Map.of("tasks","vn_task",
            "notes","vn_note",
            "reports","vn_daily_report",
            "releases","vn_release",
            "settings","vn_user_setting");
    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    private final DomainWriter domain;

    /** 使用与 MyBatis-Plus 相同的数据源和事务。 */
    EntryStore(JdbcTemplate jdbc,ObjectMapper json,DomainWriter domain){
        this.domain=domain;
        this.jdbc=jdbc;
        this.json=json;
        // 表名只取自固定清单，启动阶段即检测缺表。
        jdbc.queryForList(String.join(" UNION ALL ",TABLES.values().stream().map(t->"SELECT entry_id FROM "+t+" WHERE 1=0").toList()),String.class);
    }

    /** 按业务分组批量写入，客户端不能提供表名或所属用户。 */
    void persist(long user,long revision,Instant now,List<EntryChange> changes){
        var groups=changes.stream().collect(java.util.stream.Collectors.groupingBy(EntryChange::kind));
        groups.forEach((kind,batch)->{
            String table=Objects.requireNonNull(TABLES.get(kind));
            String sql="INSERT INTO "+table+"""
                     (org_id,entry_id,revision,content,create_time,create_user_id,update_time,update_user_id,delete_flag)
                    VALUES (?,?,?,?,?,?,?,?,?)
                    ON DUPLICATE KEY UPDATE revision=VALUES(revision),content=VALUES(content),
                    update_time=VALUES(update_time),update_user_id=VALUES(update_user_id),delete_flag=VALUES(delete_flag)
                    """;
            jdbc.batchUpdate(sql,batch,100,(ps,c)->{
                ps.setLong(1,user);
                ps.setString(2,c.key());
                ps.setLong(3,revision);
                ps.setString(4,c.value()==null?null:c.value().toString());
                ps.setTimestamp(5,Timestamp.from(now));
                ps.setLong(6,user);
                ps.setTimestamp(7,Timestamp.from(now));
                ps.setLong(8,user);
                ps.setInt(9,c.value()==null?1:0);
            });
        });
        domain.update(user,now,changes);
    }

    /** 一次联合查询读取游标后的所有最终状态，包括其他设备删除的条目。 */
    List<EntryChange> since(long user,long after,long end) throws IOException {
        List<Object> args=new ArrayList<>();
        List<String> queries=new ArrayList<>();
        TABLES.forEach((kind,table)->{
            queries.add("SELECT '"+kind+"' AS kind,entry_id,content,revision FROM "+table+" WHERE org_id=? AND revision>? AND revision<=?");
            Collections.addAll(args,user,after,end);
        });
        var rows=jdbc.query(String.join(" UNION ALL ",queries)+" ORDER BY revision,entry_id",
                (rs,n)->new EntryRow(rs.getString(1),rs.getString(2),rs.getString(3)),args.toArray());
        List<EntryChange> changes=new ArrayList<>();
        for(var row:rows)changes.add(new EntryChange(row.kind(),row.key(),row.content()==null?null:json.readTree(row.content())));
        return changes;
    }
}

record EntryRow(String kind,String key,String content) {}
