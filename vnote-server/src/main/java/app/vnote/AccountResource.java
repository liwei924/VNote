package app.vnote;

import jakarta.servlet.http.*;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.*;
import org.springframework.mail.MailException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.slf4j.LoggerFactory;
import java.io.IOException;
import java.util.Locale;
import static org.springframework.http.HttpStatus.*;

@RestController
@RequestMapping("/api")
class AccountResource {
    private final AccountService service;
    private final AccountStore store;
    private final Devices devices;
    private final AttachmentStore files;

    /** 注册账号和备份接口。 */
    AccountResource(AccountService service, AccountStore store,Devices devices,AttachmentStore files) {
        this.service=service;
        this.store=store;
        this.devices=devices;
        this.files=files;
    }

    /** 限制为常用互联网邮箱，不允许本地域名和地址列表。 */
    private String normalize(String email) {
        if (!email.matches("[a-zA-Z0-9_+.%'-]+@[a-zA-Z0-9.-]+[.][a-zA-Z]{2,63}")) {
            throw new ResponseStatusException(BAD_REQUEST,"请输入有效邮箱");
        }
        return email.toLowerCase(Locale.ROOT);
    }

    /** 更换登录身份时废弃上一个会话。 */
    private Identity start(HttpServletRequest request,String email) {
        HttpSession old=request.getSession(false);
        if (old!=null) old.invalidate();
        request.getSession(true).setAttribute("email",email);
        devices.attach(request,email);
        return new Identity(email);
    }

    /** 身份只以会话为准，客户端标识用来阻止旧标签页写错账号。 */
    private String owner(HttpServletRequest request) {
        var session=request.getSession(false);
        var email=session==null?null:(String)session.getAttribute("email");
        if (email==null || !email.equals(request.getHeader("X-VNote-Account"))) {
            throw new ResponseStatusException(UNAUTHORIZED,"登录已过期或账号已切换，请重新登录");
        }
        return email;
    }

    /** 请求注册验证码。 */
    @PostMapping("/code")
    Result code(@Valid @RequestBody EmailRequest input,HttpServletRequest request) {
        service.send(normalize(input.email()),request.getRemoteAddr());
        return new Result("验证码已发送，5 分钟内有效");
    }

    /** 验证通过后创建邮箱账号并登录。 */
    @PostMapping("/register")
    Identity register(@Valid @RequestBody RegisterRequest input,HttpServletRequest request) throws IOException {
        String email=normalize(input.email());
        service.register(email,input);
        return start(request,email);
    }

    /** 邮箱密码登录。 */
    @PostMapping("/login")
    Identity login(@Valid @RequestBody LoginRequest input,HttpServletRequest request) throws IOException {
        String email=normalize(input.email());
        service.authenticate(email,input.password(),request.getRemoteAddr());
        return start(request,email);
    }

    /** 刷新页面时读取当前登录身份，不创建新会话。 */
    @GetMapping("/session")
    Identity session(HttpServletRequest request) {
        var session=request.getSession(false);
        return new Identity(session==null?null:(String)session.getAttribute("email"));
    }

    /** 查询当前账号的活跃登录会话。 */
    @GetMapping("/devices")
    java.util.List<DeviceInfo> devices(HttpServletRequest request){
        return devices.list(owner(request),request.getSession(false));
    }

    /** 撤销其他设备，同时使其下一次同步被拒绝。 */
    @PostMapping("/devices/revoke")
    Result revoke(@Valid @RequestBody RevokeDevice device,HttpServletRequest request){
        devices.revoke(owner(request),request.getSession(false),device.id());
        return new Result("已下线");
    }

    /** 资源独立上传，不占用日常同步的正文空间。 */
    @PostMapping("/files")
    FileRef upload(@Valid @RequestBody FileContent input,HttpServletRequest request)throws IOException{
        return files.put(owner(request),input.content());
    }

    @GetMapping("/files/{id}")
    FileContent file(@PathVariable String id,HttpServletRequest request)throws IOException{
        return files.get(owner(request),id);
    }

    /** 注销只影响当前会话。 */
    @PostMapping("/logout")
    Result logout(HttpServletRequest request) {
        owner(request);
        request.getSession(false).invalidate();
        return new Result("已退出");
    }

    /** 首次全量拉取，后续按账号游标返回增量。 */
    @GetMapping("/sync")
    SyncResult pull(@RequestParam(defaultValue="-1") long after,HttpServletRequest request) throws IOException {
        return store.pull(owner(request),after);
    }

    /** 合并修改后仍由存储层比较版本，防止读取到提交之间被其他设备覆盖。 */
    @PutMapping("/sync")
    Snapshot push(@Valid @RequestBody ChangeSet input,HttpServletRequest request) throws IOException {
        String email=owner(request);
        Snapshot current=store.latest(email);
        if(current.revision()!=input.revision())throw new ResponseStatusException(CONFLICT,"请先拉取最新变更");
        SyncDocument doc=new SyncDocument(current.data());
        doc.apply(input.changes());
        return store.save(email,new BackupRequest(input.revision(),doc.export()));
    }

    /** 拉取账号快照。 */
    @GetMapping("/snapshot")
    Snapshot fetch(HttpServletRequest request) throws IOException {
        return store.latest(owner(request));
    }

    /** 接收带基础版本的快照。 */
    @PutMapping("/snapshot")
    Snapshot save(@Valid @RequestBody BackupRequest input,HttpServletRequest request) throws IOException {
        return store.save(owner(request),input);
    }

    /** 只返回预先定义的业务提示。 */
    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<Result> business(ResponseStatusException e) {
        return ResponseEntity.status(e.getStatusCode()).body(new Result(e.getReason()));
    }

    /** 数据库故障不向客户端或日志暴露 SQL 参数和用户快照。 */
    @ExceptionHandler(org.springframework.dao.DataAccessException.class)
    @ResponseStatus(SERVICE_UNAVAILABLE)
    Result unavailable(org.springframework.dao.DataAccessException ex) {
        LoggerFactory.getLogger(AccountResource.class).error("【账号-数据库不可用】{}",ex.getClass().getSimpleName());
        return new Result("数据库暂不可用，请稍后重试");
    }

    /** 隐藏校验失败的原始凭据。 */
    @ExceptionHandler(MethodArgumentNotValidException.class)
    @ResponseStatus(BAD_REQUEST)
    Result invalid() {
        return new Result("请检查邮箱、8 至 128 位密码或六位验证码");
    }

    /** 防止邮件凭据和本地路径出现在响应中。 */
    @ExceptionHandler({MailException.class, IOException.class})
    @ResponseStatus(SERVICE_UNAVAILABLE)
    Result failed(Exception e) {
        LoggerFactory.getLogger(AccountResource.class).error("【账号-请求失败】{}",e.getClass().getSimpleName());
        return new Result(e instanceof MailException?"邮件发送失败，请检查发信配置":"服务端存储异常，请稍后重试");
    }
}
