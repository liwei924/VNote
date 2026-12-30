package app.vnote;

import io.minio.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import org.slf4j.LoggerFactory;
import java.io.*;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.*;
import static org.springframework.http.HttpStatus.*;

/** 同一个账号内按文件内容去重。正文只引用对象标识，私有桶不返回公开 URL。 */
@Service
class AttachmentStore {
    private final Path home;
    private final MinioClient client;
    private final String bucket;

    AttachmentStore(@Value("${vnote.home}") String dir,@Value("${vnote.object.endpoint:}") String endpoint,
            @Value("${vnote.object.user:}") String user,@Value("${vnote.object.password:}") String password,
            @Value("${vnote.object.bucket:vnote}") String bucket) throws Exception {
        home=Path.of(dir,"attachments");
        this.bucket=bucket;
        client=endpoint.isBlank()?null:MinioClient.builder().endpoint(endpoint).credentials(user,password).build();
        if(client!=null&&!client.bucketExists(BucketExistsArgs.builder().bucket(bucket).build())){
            client.makeBucket(MakeBucketArgs.builder().bucket(bucket).build());
        }
    }

    /** 接收浏览器规范化后的图片或附件，限制原始文件为 8 MiB。 */
    FileRef put(String email,String data) throws IOException {
        int comma=data.indexOf(',');
        if(comma<0||comma>80||!data.substring(0,comma).matches("data:(image/(png|jpeg|webp)|application/octet-stream);base64"))
            throw new ResponseStatusException(BAD_REQUEST,"附件格式无效");
        byte[] raw;
        try{raw=Base64.getDecoder().decode(data.substring(comma+1));}
        catch(IllegalArgumentException e){throw new ResponseStatusException(BAD_REQUEST,"附件编码错误");}
        if(raw.length==0||raw.length>8388608)throw new ResponseStatusException(PAYLOAD_TOO_LARGE,"附件限 8 MiB");
        try {
            byte[] bytes=data.getBytes(java.nio.charset.StandardCharsets.US_ASCII);
            String id=HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
            String key=AccountStore.accountKey(email)+"/"+id;
            if(client!=null){
                client.putObject(PutObjectArgs.builder().bucket(bucket).object(key)
                    .stream(new ByteArrayInputStream(bytes),bytes.length,-1).contentType("application/octet-stream").build());
            }else{
                Path target=home.resolve(key);
                Files.createDirectories(target.getParent());
                if(!Files.exists(target)){
                    Path temp=Files.createTempFile(target.getParent(),"upload-",".tmp");
                    try{Files.write(temp,bytes);Files.move(temp,target,StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);}
                    finally{Files.deleteIfExists(temp);}
                }
            }
            return new FileRef(id);
        }catch(Exception ex){throw failure(ex);}
    }

    /** 由当前会话拼接对象前缀，阻止其他账号读取同名资源。 */
    FileContent get(String email,String id) throws IOException {
        if(!id.matches("[0-9a-f]{64}"))throw new ResponseStatusException(BAD_REQUEST,"无效的文件标识");
        String key=AccountStore.accountKey(email)+"/"+id;
        try(InputStream stream=client==null?Files.newInputStream(home.resolve(key)):
                client.getObject(GetObjectArgs.builder().bucket(bucket).object(key).build())){
            byte[] bytes=stream.readNBytes(12000000);
            if(!HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes)).equals(id))
                throw new IOException("对象内容校验失败");
            return new FileContent(new String(bytes,java.nio.charset.StandardCharsets.US_ASCII));
        }catch(NoSuchFileException e){throw new ResponseStatusException(NOT_FOUND,"附件不存在");}
        catch(io.minio.errors.ErrorResponseException e){
            if("NoSuchKey".equals(e.errorResponse().code()))throw new ResponseStatusException(NOT_FOUND,"附件不存在");
            throw failure(e);
        }catch(Exception ex){throw failure(ex);}
    }

    private IOException failure(Exception ex){
        LoggerFactory.getLogger(AttachmentStore.class).warn("附件存储请求失败 {}",ex.getClass().getSimpleName());
        return new IOException("附件存储不可用",ex);
    }
}
record FileContent(@jakarta.validation.constraints.NotBlank String content) {}
record FileRef(String id) {}
