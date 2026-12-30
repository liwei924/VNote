package app.vnote;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;
import java.nio.charset.StandardCharsets;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.*;

/** 兼容原快照；新增和修改使用稳定 ID，删除用空值表示。 */
final class SyncDocument {
    static final List<String> GROUPS=List.of("tasks","notes","releases","reports","settings");
    private final Map<String,LinkedHashMap<String,JsonNode>> rows=new LinkedHashMap<>();

    /** 旧数据按原顺序分配可重复生成的 ID，客户端首次读取时一并获取。 */
    SyncDocument(JsonNode doc) {
        for(String group:GROUPS) rows.put(group,new LinkedHashMap<>());
        if(doc==null)return;
        for(String group:GROUPS.subList(0,3)){
            int i=0;
            for(JsonNode row:doc.path(group)){
                if(!(row instanceof ObjectNode object))throw invalid();
                if(!object.has("id"))object.put("id",UUID.nameUUIDFromBytes((group+"/"+i).getBytes(StandardCharsets.UTF_8)).toString());
                String key=object.path("id").asText();
                put(new EntryChange(group,key,object),true);
                i++;
            }
        }
        doc.path("reports").properties().forEach(e->put(new EntryChange("reports",e.getKey(),e.getValue()),true));
        if(doc.has("avatar"))put(new EntryChange("settings","avatar",doc.get("avatar")),true);
    }

    /** 限制客户端可写字段与键，拒绝同一批中重复操作。 */
    void apply(List<EntryChange> changes){
        Set<String> seen=new HashSet<>();
        for(EntryChange c:changes){
            if(c==null || !seen.add(c.kind()+"/"+c.key()))throw invalid();
            // 旧快照可继续读取；新协议不允许写入客户端无法打开的数据。
            var v=c.value();
            if(v!=null&&!v.isNull()){
                if("tasks".equals(c.kind())||"notes".equals(c.kind())){
                    if(!v.path("title").isTextual()||!v.path("date").asText().matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")
                            ||!level(v.path("cat"))||v.has("priority")&&!level(v.get("priority")))throw invalid();
                }else if("releases".equals(c.kind())){
                    if(!v.path("project").isTextual()||!v.path("version").isTextual()||!v.path("changes").isArray())throw invalid();
                    for(var line:v.get("changes"))if(!line.isArray()||line.size()!=2||!line.get(0).isTextual()||!line.get(1).isTextual())throw invalid();
                }
            }
            put(c,false);
        }
    }

    /** 优先级和分类均只接受三档整数值。 */
    private boolean level(JsonNode n){
        return n.isInt()&&n.intValue()>=0&&n.intValue()<=2;
    }

    /** 所有数据均按服务端会话隔离，条目 ID 只在对应账号和业务表内唯一。 */
    private void put(EntryChange c,boolean initial){
        var group=rows.get(c.kind());
        String key=c.key();
        JsonNode value=c.value();
        if(group==null || key==null || !key.matches("[a-zA-Z0-9_-]{1,64}") || initial&&group.containsKey(key))throw invalid();
        if(value==null||value.isNull()){
            if(initial)throw invalid();
            group.remove(key);
            return;
        }
        boolean valid=switch(c.kind()){
            case "settings" -> key.equals("avatar")&&value.isTextual();
            case "reports" -> key.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")&&value.isArray()&&value.size()==2
                    &&value.get(0).isTextual()&&value.get(1).isTextual();
            default -> value.isObject()&&value.path("id").isTextual()&&key.equals(value.get("id").textValue());
        };
        if(!valid)throw invalid();
        group.put(key,value);
    }

    /** 保持旧版桌面端读取的 JSON 格式。 */
    ObjectNode export(){
        var out=JsonNodeFactory.instance.objectNode();
        for(String kind:GROUPS.subList(0,3))out.putArray(kind).addAll(rows.get(kind).values());
        out.putObject("reports").setAll(rows.get("reports"));
        out.setAll(rows.get("settings"));
        return out;
    }

    /** 只写入修改或删除的条目，未变的富文本不参与批量写入。 */
    List<EntryChange> diff(SyncDocument before){
        List<EntryChange> changes=new ArrayList<>();
        for(String kind:GROUPS){
            var old=before.rows.get(kind);
            var next=rows.get(kind);
            Set<String> keys=new LinkedHashSet<>(next.keySet());
            keys.addAll(old.keySet());
            for(String key:keys)if(!Objects.equals(next.get(key),old.get(key)))changes.add(new EntryChange(kind,key,next.get(key)));
        }
        return changes;
    }

    /** 不在异常中输出用户正文。 */
    private static ResponseStatusException invalid(){
        return new ResponseStatusException(BAD_REQUEST,"同步条目或标识格式错误");
    }
}

record EntryChange(String kind,String key,JsonNode value) {}
record ChangeSet(@jakarta.validation.constraints.NotNull @jakarta.validation.constraints.PositiveOrZero Long revision,
                 @jakarta.validation.constraints.NotEmpty List<EntryChange> changes) {}
record SyncResult(long revision,JsonNode data,List<EntryChange> changes) {}
