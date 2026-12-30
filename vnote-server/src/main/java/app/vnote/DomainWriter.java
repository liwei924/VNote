package app.vnote;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.*;
import java.time.Instant;
import java.sql.Timestamp;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/** 同步事务内维护可直接查询的业务字段，完整 JSON 用于旧客户端兼容。 */
@Repository
@Profile("mysql")
class DomainWriter {
    private final JdbcTemplate jdbc;

    DomainWriter(JdbcTemplate jdbc){
        this.jdbc=jdbc;
        jdbc.queryForList("SELECT release_id FROM vn_release_detail WHERE 1=0",String.class);
    }

    /** 每类数据只发起批量请求，避免逐条读写。 */
    void update(long user,Instant instant,List<EntryChange> changes){
        Timestamp now=Timestamp.from(instant);
        List<Object[]> tasks=new ArrayList<>(),notes=new ArrayList<>(),reports=new ArrayList<>();
        List<Object[]> reset=new ArrayList<>(),versions=new ArrayList<>(),details=new ArrayList<>();
        Map<String,Object[]> projects=new LinkedHashMap<>();
        for(var change:changes){
            String key=change.key();
            JsonNode row=change.value();
            if("releases".equals(change.kind()))reset.add(new Object[]{user,key});
            if(row==null)continue;
            String date=row.path("date").asText("");
            switch(change.kind()){
                case "tasks" -> tasks.add(new Object[]{row.path("title").asText(),row.path("cat").asInt(),date,
                    row.path("priority").asInt(1),row.path("done").asBoolean()?1:0,row.path("finished").asText(""),
                    row.path("memo").asText(""),user,key});
                case "notes" -> notes.add(new Object[]{row.path("title").asText(),row.path("cat").asInt(),date,
                    row.path("body").asText(""),row.path("html").asText(""),user,key});
                case "reports" -> reports.add(new Object[]{row.path(0).asText(),row.path(1).asText(),user,key});
                case "releases" -> {
                    String name=row.path("project").asText();
                    String project=AccountStore.accountKey(name);
                    projects.put(project,new Object[]{user,project,name,now,user,now,user});
                    versions.add(new Object[]{project,row.path("version").asText(),date,row.path("impact").asText(),
                        row.path("attention").asText(),row.path("memo").asText(),user,key});
                    int number=0;
                    for(JsonNode line:row.path("changes"))details.add(new Object[]{user,key,++number,line.path(0).asText(),
                        line.path(1).asText(),now,user,now,user});
                }
                default -> { /* 账号偏好沿用键值存储。 */ }
            }
        }
        batch("UPDATE vn_task SET title=?,category_id=?,plan_day=?,priority=?,completed=?,finished_day=?,memo=? WHERE org_id=? AND entry_id=?",tasks);
        batch("UPDATE vn_note SET title=?,category_id=?,record_day=?,plain_body=?,rich_body=? WHERE org_id=? AND entry_id=?",notes);
        batch("UPDATE vn_daily_report SET yesterday=?,today=? WHERE org_id=? AND entry_id=?",reports);
        // 先释放本批版本的唯一键，再写新版本，允许同批交换版本号。
        batch("UPDATE vn_release SET project_key=NULL,version_no=NULL WHERE org_id=? AND entry_id=?",reset);
        batch("DELETE FROM vn_release_detail WHERE org_id=? AND release_id=?",reset);
        batch("""
            INSERT INTO vn_project(org_id,project_key,project_name,create_time,create_user_id,update_time,update_user_id)
            VALUES(?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE update_time=VALUES(update_time),update_user_id=VALUES(update_user_id)
            """,new ArrayList<>(projects.values()));
        batch("""
            UPDATE vn_release SET project_key=?,version_no=?,released_day=?,impact=?,attention=?,memo=?
            WHERE org_id=? AND entry_id=?
            """,versions);
        batch("""
            INSERT INTO vn_release_detail(org_id,release_id,line_no,module_name,description,create_time,create_user_id,update_time,update_user_id)
            VALUES(?,?,?,?,?,?,?,?,?)
            """,details);
    }

    private void batch(String sql,List<Object[]> rows){
        if(!rows.isEmpty())jdbc.batchUpdate(sql,rows);
    }
}
