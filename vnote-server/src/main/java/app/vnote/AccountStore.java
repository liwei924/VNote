package app.vnote;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Repository;
import org.springframework.web.server.ResponseStatusException;
import java.io.IOException;
import java.nio.file.*;
import java.security.*;
import java.time.Instant;
import java.util.HexFormat;
import static java.nio.charset.StandardCharsets.UTF_8;
import static org.springframework.http.HttpStatus.*;

abstract class AccountStore {
    abstract Credential credentials(String email) throws IOException;
    abstract void create(String email, Credential user) throws IOException;
    abstract Snapshot latest(String email) throws IOException;
    abstract Snapshot save(String email, BackupRequest input) throws IOException;

    /** 文件模式只保存完整快照；游标一致时无需传正文。 */
    SyncResult pull(String email,long after) throws IOException {
        Snapshot current=latest(email);
        return new SyncResult(current.revision(),after==current.revision()?null:
                new SyncDocument(current.data()).export(),java.util.List.of());
    }

    /** 两种存储共用原账号标识，便于后续按目录迁移。 */
    static String accountKey(String email) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(email.getBytes(UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /** 统一校验桌面端快照，避免不同模式对资料格式要求不一致。 */
    static void validate(BackupRequest input) {
        var data=input.data();
        if (!data.isObject() || !data.path("tasks").isArray() || !data.path("notes").isArray()
                || !data.path("releases").isArray() || !data.path("reports").isObject()) {
            throw new ResponseStatusException(BAD_REQUEST,"资料格式错误");
        }
        var avatar=data.path("avatar");
        if (!avatar.isMissingNode() && (!avatar.isTextual() || avatar.textValue().length()>200000
                || (!avatar.textValue().isEmpty() && !avatar.textValue().startsWith("data:image/jpeg;base64,")))) {
            throw new ResponseStatusException(BAD_REQUEST,"头像格式错误");
        }
    }
}

@Repository
@org.springframework.context.annotation.Profile("!mysql")
class FileAccountStore extends AccountStore {
    private final Path home;
    private final ObjectMapper mapper;

    /** 单实例文件存储使用独立私有目录。 */
    FileAccountStore(@Value("${vnote.home}") String dir, ObjectMapper mapper) throws IOException {
        this.home=Files.createDirectories(Path.of(dir));
        this.mapper=mapper;
    }

    /** 保持原有目录布局。 */
    private Path folder(String email) {
        return home.resolve(accountKey(email));
    }

    /** 同目录临时文件写完后原子替换，读者只能看到完整版本。 */
    private void persist(Path path,Object value) throws IOException {
        Files.createDirectories(path.getParent());
        Path tmp=Files.createTempFile(path.getParent(),"save-", ".tmp");
        try {
            mapper.writeValue(tmp.toFile(),value);
            Files.move(tmp,path,StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    /** 未注册时返回空凭据。 */
    Credential credentials(String email) throws IOException {
        Path path=folder(email).resolve("account.json");
        return Files.exists(path)?mapper.readValue(path.toFile(),Credential.class):null;
    }

    /** 同一邮箱不得覆盖已有凭据。 */
    synchronized void create(String email,Credential user) throws IOException {
        if (credentials(email)!=null) throw new ResponseStatusException(CONFLICT,"该邮箱已注册，请登录");
        persist(folder(email).resolve("account.json"),user);
    }

    /** 读取当前账号最新快照。 */
    Snapshot latest(String email) throws IOException {
        Path path=folder(email).resolve("latest.json");
        return Files.exists(path)?mapper.readValue(path.toFile(),Snapshot.class):new Snapshot(0,null,null);
    }

    /** 同一实例内串行比较版本，保留上一个快照以便人工恢复。 */
    synchronized Snapshot save(String email,BackupRequest input) throws IOException {
        validate(input);
        var data=input.data();
        if(mapper.writeValueAsBytes(data).length>16777216)
            throw new ResponseStatusException(PAYLOAD_TOO_LARGE,"资料总量超过 16 MiB");
        Snapshot old=latest(email);
        if (old.revision()!=input.revision()) throw new ResponseStatusException(CONFLICT,"其他设备已有更新，请先处理冲突");
        Snapshot next=new Snapshot(old.revision()+1,Instant.now(),data);
        if (old.revision()>0) persist(folder(email).resolve("previous.json"),old);
        persist(folder(email).resolve("latest.json"),next);
        return new Snapshot(next.revision(),next.updated(),null);
    }
}
