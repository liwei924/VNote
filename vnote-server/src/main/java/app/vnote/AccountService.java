package app.vnote;

import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import java.io.IOException;
import java.security.*;
import java.time.Instant;
import java.util.*;
import static org.springframework.http.HttpStatus.*;

@Service
class AccountService {
    private final SecureRandom random=new SecureRandom();
    private final Map<String,Challenge> codes=new HashMap<>();
    private final Map<String,Window> limits=new HashMap<>();
    private final AccountStore store;
    private final CodeMailer mailer;
    private final LoginSecurity shared;

    /** 账号服务共用一个限流与验证码状态。 */
    AccountService(AccountStore store, CodeMailer mailer, Optional<LoginSecurity> shared) {
        this.store=store;
        this.mailer=mailer;
        this.shared=shared.orElse(null);
    }

    /** 每个窗口独立计数，到期释放。 */
    private synchronized void limit(String key,int max,int seconds) {
        if(shared!=null){
            if(!shared.allowed(key,max,seconds))throw new ResponseStatusException(TOO_MANY_REQUESTS,"操作频繁，请稍后再试");
            return;
        }
        var now=Instant.now();
        limits.values().removeIf(w->!w.end().isAfter(now));
        var w=limits.getOrDefault(key,new Window(now.plusSeconds(seconds),0));
        if (w.count()>=max) throw new ResponseStatusException(TOO_MANY_REQUESTS,"操作频繁，请稍后再试");
        limits.put(key,new Window(w.end(),w.count()+1));
    }

    /** 同一邮箱只允许最新一次申请的验证码生效。 */
    void send(String email,String ip) {
        limit("source:"+ip,20,600);
        limit("address:"+email,1,60);
        limit("quota:"+email,6,3600);
        String code=String.format(Locale.ROOT,"%06d",random.nextInt(1000000));
        var challenge=new Challenge(code,Instant.now().plusSeconds(300),0);
        if(shared!=null)shared.issue(email,code);
        else synchronized(this) {
            codes.values().removeIf(c->!c.expires().isAfter(Instant.now()));
            codes.put(email,challenge);
        }
        try {
            mailer.send(email,code);
        } catch (RuntimeException e) {
            if(shared!=null)shared.cancel(email,code);
            else synchronized(this) { codes.remove(email,challenge); }
            throw e;
        }
    }

    /** 校验成功立即消费，连续五次错误则作废。 */
    private synchronized void verify(String email,String code) {
        if(shared!=null){
            if(shared.consume(email,code))return;
            throw new ResponseStatusException(BAD_REQUEST,"验证码错误或已过期");
        }
        Challenge c=codes.remove(email);
        if (c!=null && c.expires().isAfter(Instant.now())) {
            if (c.code().equals(code)) return;
            if (c.attempts()<4) codes.put(email,new Challenge(c.code(),c.expires(),c.attempts()+1));
        }
        throw new ResponseStatusException(BAD_REQUEST,"验证码错误或已过期");
    }

    /** 使用 JDK 标准密码派生算法，每个邮箱独立随机盐。 */
    private byte[] derive(String password,byte[] salt) {
        var spec=new PBEKeySpec(password.toCharArray(),salt,600000,256);
        try {
            return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        } finally {
            spec.clearPassword();
        }
    }

    /** 先验证邮箱所有权，再创建凭据。 */
    void register(String email,RegisterRequest input) throws IOException {
        verify(email,input.code());
        byte[] salt=new byte[16];
        random.nextBytes(salt);
        var hex=HexFormat.of();
        store.create(email,new Credential(hex.formatHex(salt),hex.formatHex(derive(input.password(),salt))));
    }

    /** 登录失败统一提示，避免直接披露邮箱是否已注册。 */
    void authenticate(String email,String password,String ip) throws IOException {
        limit("ip:"+ip,60,300);
        limit("login:"+email,10,300);
        Credential user=store.credentials(email);
        var hex=HexFormat.of();
        byte[] hash=derive(password,user==null?new byte[16]:hex.parseHex(user.salt()));
        if (user==null || !MessageDigest.isEqual(hash,hex.parseHex(user.hash()))) {
            throw new ResponseStatusException(UNAUTHORIZED,"邮箱或密码错误");
        }
    }
}
