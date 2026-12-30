package app.vnote;

import java.time.Duration;
import java.util.List;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Component;

/** Redis 只管理限流窗口和短期验证码。一次校验和消费作为原子操作执行。 */
@Component
@ConditionalOnProperty(name="vnote.redis",havingValue="true")
class LoginSecurity {
    private final StringRedisTemplate redis;
    private static final DefaultRedisScript<Long> LIMIT=new DefaultRedisScript<>("""
        local n=redis.call('INCR',KEYS[1])
        if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end
        return n
        """,Long.class);
    private static final DefaultRedisScript<Long> VERIFY=new DefaultRedisScript<>("""
        local value=redis.call('GET',KEYS[1])
        if not value then return 0 end
        if string.sub(value,1,6)==ARGV[1] then redis.call('DEL',KEYS[1]);return 1 end
        local tries=tonumber(string.sub(value,8))+1
        local ttl=redis.call('PTTL',KEYS[1])
        if tries>=5 or ttl<=0 then redis.call('DEL',KEYS[1])
        else redis.call('PSETEX',KEYS[1],ttl,string.sub(value,1,7)..tries) end
        return 0
        """,Long.class);
    private static final DefaultRedisScript<Long> CANCEL=new DefaultRedisScript<>("""
        if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('DEL',KEYS[1]) end
        return 0
        """,Long.class);

    LoginSecurity(StringRedisTemplate redis){this.redis=redis;}

    /** 不将邮箱及 IP 明文放入键名。 */
    boolean allowed(String key,int max,int seconds){
        Long n=redis.execute(LIMIT,List.of("vn:limit:"+AccountStore.accountKey(key)),String.valueOf(seconds));
        return n!=null&&n<=max;
    }

    private String key(String email){return "vn:otp:"+AccountStore.accountKey(email);}

    /** 五分钟后自动过期。 */
    void issue(String email,String code){redis.opsForValue().set(key(email),code+":0",Duration.ofMinutes(5));}

    /** 发信失败只能清理本次申请的验证码。 */
    void cancel(String email,String code){redis.execute(CANCEL,List.of(key(email)),code+":0");}

    boolean consume(String email,String code){return Long.valueOf(1).equals(redis.execute(VERIFY,List.of(key(email)),code));}
}
