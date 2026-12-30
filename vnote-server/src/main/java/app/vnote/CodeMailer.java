package app.vnote;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE;

@Component
class CodeMailer {
    private final JavaMailSender sender;
    private final String host;
    private final String from;

    /** 从环境配置读取发件身份。 */
    CodeMailer(JavaMailSender sender, @Value("${spring.mail.host}") String host,
               @Value("${vnote.from}") String from) {
        this.sender=sender;
        this.host=host;
        this.from=from;
    }

    /** 仅通过邮件传递验证码，接口及日志不回传明文。 */
    void send(String email, String code) {
        if (host.isBlank() || from.isBlank()) {
            throw new ResponseStatusException(SERVICE_UNAVAILABLE,"未配置 SMTP 发信服务");
        }
        var mail=new SimpleMailMessage();
        mail.setFrom(from);
        mail.setTo(email);
        mail.setSubject("VNote 微记 · 注册验证码");
        mail.setText("你的注册验证码为 "+code+"，5 分钟内有效。请勿转发。若非本人操作，请忽略本邮件。");
        sender.send(mail);
    }
}
