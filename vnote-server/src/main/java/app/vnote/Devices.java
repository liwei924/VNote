package app.vnote;

import jakarta.servlet.http.*;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.*;

/** 单实例会话注册表。公开设备标识与会话 Cookie 完全独立。 */
@Component
class Devices {
    private final Map<String,ActiveDevice> sessions=new ConcurrentHashMap<>();

    /** 容器超时、退出或切换账号后同步注销在线设备。 */
    void attach(HttpServletRequest request,String email){
        String id=UUID.randomUUID().toString();
        HttpSession session=request.getSession();
        String agent=Objects.toString(request.getHeader("User-Agent"),"");
        String label=agent.startsWith("VNote/")?"VNote 桌面端":
                agent.contains("Edg/")?"Edge":agent.contains("Chrome/")?"Chrome":agent.contains("Firefox/")?"Firefox":"浏览器";
        sessions.put(id,new ActiveDevice(email,session,label,Instant.now()));
        session.setAttribute("binding",new HttpSessionBindingListener(){
            @Override public void valueUnbound(HttpSessionBindingEvent e){sessions.remove(id);}
        });
    }

    /** 仅列出当前邮箱的会话，绝不返回 Cookie 或凭据。 */
    List<DeviceInfo> list(String email,HttpSession current){
        List<DeviceInfo> result=new ArrayList<>();
        sessions.forEach((id,d)->{
            if(email.equals(d.email()))try{
                result.add(new DeviceInfo(id,d.label(),d.start(),Instant.ofEpochMilli(d.session().getLastAccessedTime()),
                    current.getId().equals(d.session().getId())));
            }catch(IllegalStateException expired){sessions.remove(id,d);}
        });
        result.sort(Comparator.comparing(DeviceInfo::lastSeen).reversed());
        return result;
    }

    /** 只允许撤销自己的其他会话。 */
    void revoke(String email,HttpSession current,String id){
        ActiveDevice d=sessions.get(id);
        if(d==null||!email.equals(d.email()))throw new ResponseStatusException(NOT_FOUND,"设备已下线");
        if(d.session().getId().equals(current.getId()))throw new ResponseStatusException(BAD_REQUEST,"请使用退出登录");
        if(sessions.remove(id,d))try{d.session().invalidate();}catch(IllegalStateException ignored){
            // 设备已因会话超时下线，目标状态已达到。
        }
    }
}
record ActiveDevice(String email,HttpSession session,String label,Instant start) {}
record DeviceInfo(String id,String name,Instant login,Instant lastSeen,boolean current) {}
record RevokeDevice(@jakarta.validation.constraints.NotBlank String id) {}
