package app.vnote;

import org.springframework.boot.SpringApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import java.net.*;
import java.net.http.*;
import java.nio.file.Files;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;

// 只在独立测试进程中捕获邮件，不连接任何外部 SMTP 服务。
public class AccountSmoke {
    private static final ConcurrentMap<String,String> inbox=new ConcurrentHashMap<>();
    private static String base;
    private static final String EMAIL="test@example.org";

    /** 测试替身仅存在于测试源码，不进入发行包。 */
    @Bean @Primary
    CodeMailer testMailer(){
        return new CodeMailer(null,"test","test") {
            /** 将一次性验证码投递给进程内的测试邮箱。 */
            @Override void send(String email,String code){inbox.put(email,code);}
        };
    }

    /** 每台模拟设备使用独立 Cookie 存储。 */
    static HttpClient device(){
        return HttpClient.newBuilder().cookieHandler(new CookieManager(null,CookiePolicy.ACCEPT_ALL)).build();
    }

    /** 发送同源 JSON 请求并验证状态码，异常中不输出凭据。 */
    static String call(HttpClient client,String path,String json,int expected) throws Exception {
        return callAs(client,path,json,expected,EMAIL);
    }

    /** 以指定页面的邮箱标识请求，用于验证账号切换后的旧页面被拒绝。 */
    static String callAs(HttpClient client,String path,String json,int expected,String account) throws Exception {
        var req=HttpRequest.newBuilder(URI.create(base+path)).header("X-VNote","1")
                .header("X-VNote-Account",account).header("Content-Type","application/json");
        if(json!=null)req.method(path.equals("snapshot")||path.equals("sync")?"PUT":"POST",HttpRequest.BodyPublishers.ofString(json));
        var res=client.send(req.build(),HttpResponse.BodyHandlers.ofString());
        if(res.statusCode()!=expected)throw new AssertionError(path+" "+res.statusCode()+" expected "+expected);
        return res.body();
    }

    /** 模拟两个已登录设备基于同一版本同时修改，必须恰好有一个成功。 */
    static void race(HttpClient a,HttpClient b) throws Exception {
        var requests=java.util.stream.Stream.of(a,b).map(client->{
            String title=client==a?"设备甲":"设备乙";
            String body="""
                    {"revision":1,"data":{"notes":[{"title":"%s"}],"reports":{},"tasks":[],"releases":[]}}
                    """.formatted(title);
            var request=HttpRequest.newBuilder(URI.create(base+"snapshot")).header("X-VNote","1")
                    .header("X-VNote-Account",EMAIL).header("Content-Type","application/json")
                    .PUT(HttpRequest.BodyPublishers.ofString(body)).build();
            return client.sendAsync(request,HttpResponse.BodyHandlers.discarding());
        }).toList();
        int first=requests.get(0).get().statusCode();
        int second=requests.get(1).get().statusCode();
        if (!((first==200 && second==409)||(first==409 && second==200))) throw new AssertionError("冲突保护失效");
        if (!call(b,"snapshot",null,200).contains(first==200?"设备甲":"设备乙")) throw new AssertionError("提交结果不一致");
    }

    /** 从注册到第二设备登录，验证错误验证码、冲突和注销。 */
    public static void main(String[] args) throws Exception {
        try(var ctx=SpringApplication.run(new Class<?>[]{VNoteApplication.class,AccountSmoke.class},
                new String[]{"--server.port=0","--vnote.home="+Files.createTempDirectory("vnote-it")})){
            base="http://127.0.0.1:"+ctx.getEnvironment().getProperty("local.server.port")+"/api/";
            var a=device();var b=device();
            var mapper=ctx.getBean(com.fasterxml.jackson.databind.ObjectMapper.class);
            var email=new EmailRequest(EMAIL);
            String password=java.util.UUID.randomUUID().toString();
            var login=mapper.writeValueAsString(new LoginRequest(EMAIL,password));
            call(a,"snapshot",null,401);
            call(a,"code",mapper.writeValueAsString(new EmailRequest("no-email")),400);
            call(a,"code",mapper.writeValueAsString(email),200);
            call(a,"code",mapper.writeValueAsString(email),429);
            String code=inbox.remove(EMAIL);
            var wrong=code.equals("000000")?"111111":"000000";
            call(a,"register",mapper.writeValueAsString(new RegisterRequest(EMAIL,password,wrong)),400);
            var signup=mapper.writeValueAsString(new RegisterRequest(EMAIL,password,code));
            call(a,"register",signup,200);
            call(b,"register",signup,400);
            var body="""
                    {"revision":0,"data":{"notes":[],"reports":{},"tasks":[],"releases":[],"avatar":""}}
                    """;
            call(a,"snapshot",body,200);
            call(b,"login",login,200);
            if(!call(b,"snapshot",null,200).contains("\"revision\":1"))throw new AssertionError();
            call(b,"snapshot",body,409);
            race(a,b);
            call(a,"logout","{}",200);
            call(a,"snapshot",null,401);
            call(b,"snapshot",null,200);
            String other="other@example.org";
            call(a,"code",mapper.writeValueAsString(new EmailRequest(other)),200);
            call(a,"register",mapper.writeValueAsString(new RegisterRequest(other,password,inbox.remove(other))),200);
            call(a,"snapshot",body,401);
            if(!callAs(a,"snapshot",null,200,other).contains("\"revision\":0"))throw new AssertionError();
            callAs(a,"snapshot",body,200,other);
            if(!call(b,"snapshot",null,200).contains("\"revision\":2"))throw new AssertionError();
            callAs(b,"snapshot",null,401,other);
            // 跨版本增量写、旧游标拒绝、删除传播与账号隔离。
            String changes="""
                    {"revision":2,"changes":[{"kind":"tasks","key":"abc","value":{"id":"abc","title":"联合测试","date":"2026-12-29","cat":0}}]}
                    """;
            call(b,"sync",changes.replace("\"cat\":0","\"cat\":10"),400);
            call(b,"sync",changes.replace("tasks","untrusted"),400);
            call(b,"sync",changes,200);
            call(b,"sync",changes,409);
            if(!call(b,"sync?after=2",null,200).contains("联合测试"))throw new AssertionError("缺少增量");
            call(b,"sync",changes.replace("联合测试","二次更新").replace("revision\":2","revision\":3"),200);
            if(!call(b,"sync?after=2",null,200).contains("二次更新"))throw new AssertionError("未合并增量");
            call(b,"sync","{\"revision\":4,\"changes\":[{\"kind\":\"tasks\",\"key\":\"abc\",\"value\":null}]}",200);
            if(call(b,"sync?after=4",null,200).contains("二次更新")||call(b,"snapshot",null,200).contains("abc"))throw new AssertionError("删除失败");
            if(callAs(a,"sync",null,200,other).contains("设备"))throw new AssertionError("跨账号读取");
            // 账号内附件读取、跨账号隔离及两个项目版本的业务字段。
            String resource="{\"content\":\"data:application/octet-stream;base64,SGVsbG8=\"}";
            var ref=mapper.readTree(call(b,"files",resource,200)).get("id").asText();
            if(!call(b,"files/"+ref,null,200).contains("SGVsbG8="))throw new AssertionError("附件错误");
            callAs(a,"files/"+ref,null,404,other);
            call(b,"sync","""
                    {"revision":5,"changes":[
                      {"kind":"reports","key":"2026-12-29","value":["昨日","计划"]},
                      {"kind":"releases","key":"r1","value":{"id":"r1","project":"项目甲","version":"1.0","changes":[["模块甲","添加示例"],["模块乙","更新示例"]]}},
                      {"kind":"releases","key":"r2","value":{"id":"r2","project":"项目甲","version":"1.1","changes":[["模块甲","调整顺序"]]}}
                    ]}
                    """,200);
            if(ctx.containsBean("domainWriter")){
                var sql=ctx.getBean(org.springframework.jdbc.core.JdbcTemplate.class);
                if(sql.queryForObject("SELECT COUNT(*) FROM vn_release_detail",Integer.class)!=3||
                        sql.queryForObject("SELECT COUNT(*) FROM vn_project",Integer.class)!=1)
                    throw new AssertionError("版本明细未入库");
            }
            var c=device();
            call(c,"login",login,200);
            var devices=mapper.readTree(call(b,"devices",null,200));
            if(devices.size()!=2)throw new AssertionError("会话不一致");
            for(var d:devices)if(!d.get("current").asBoolean())
                call(b,"devices/revoke","{\"id\":\""+d.get("id").asText()+"\"}",200);
            call(c,"snapshot",null,401);
            call(b,"snapshot",null,200);
            System.out.println("VNOTE_SMOKE_PASS");
        }
    }
}
