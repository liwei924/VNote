package app.vnote;

import com.baomidou.mybatisplus.core.toolkit.IdWorker;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.context.annotation.Profile;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.time.Instant;
import static org.springframework.http.HttpStatus.*;

@Repository
@Profile("mysql")
class MysqlAccountStore extends AccountStore {
    private final StorageMapper db;
    private final ObjectMapper json;
    private final EntryStore entries;

    /** 连接或表结构异常时直接阻止启动。 */
    MysqlAccountStore(StorageMapper db,ObjectMapper json,EntryStore entries) {
        this.entries=entries;
        this.db=db;
        this.json=json;
        db.checkSchema();
    }

    /** 仅按服务端规范化后的邮箱摘要查找。 */
    @Override public Credential credentials(String email) {
        return db.credentials(accountKey(email));
    }

    /** 唯一索引处理并发注册，账号和初始版本同时提交。 */
    @Override @Transactional
    public void create(String email,Credential user) {
        long id=IdWorker.getId();
        Instant now=Instant.now();
        try {
            db.register(id,accountKey(email),user,now);
            db.initialize(id,now);
        } catch (DuplicateKeyException ex) {
            throw new ResponseStatusException(CONFLICT,"账号创建冲突，请登录或重试");
        }
    }

    /** 与文件模式保持相同的零版本语义。 */
    @Override public Snapshot latest(String email) throws IOException {
        StoredSnapshot row=db.latest(accountKey(email));
        if (row==null) throw new ResponseStatusException(UNAUTHORIZED,"账号不可用");
        if (row.revision()==0) return new Snapshot(0,null,null);
        return new Snapshot(row.revision(),row.updated(),json.readTree(row.payload()));
    }

    /** 固定一致性视图，避免读取游标后又读到下一版条目。 */
    @Override @Transactional(readOnly=true,isolation=org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public SyncResult pull(String email,long after) throws IOException {
        var head=db.head(accountKey(email));
        if(head==null) throw new ResponseStatusException(UNAUTHORIZED,"账号不可用");
        if(after<=0||after>head.revision())return super.pull(email,after);
        return new SyncResult(head.revision(),null,after==head.revision()?java.util.List.of():
                entries.since(head.id(),after,head.revision()));
    }

    /** 快照与业务表在同一事务提交，竞争失败不会留下部分更新。 */
    @Override @Transactional(rollbackFor=Exception.class)
    public Snapshot save(String email,BackupRequest input) throws IOException {
        validate(input);
        var before=new SyncDocument(latest(email).data());
        var next=new SyncDocument(input.data());
        String payload=json.writeValueAsString(next.export());
        if(payload.getBytes(java.nio.charset.StandardCharsets.UTF_8).length>16777216)
            throw new ResponseStatusException(PAYLOAD_TOO_LARGE,"资料总量超过 16 MiB");
        Instant now=Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MILLIS);
        if (db.advance(accountKey(email),input.revision(),payload,now)!=1) {
            throw new ResponseStatusException(CONFLICT,"其他设备已有更新，请先处理冲突");
        }
        entries.persist(db.head(accountKey(email)).id(),input.revision()+1,now,next.diff(before));
        return new Snapshot(input.revision()+1,now,null);
    }
}
