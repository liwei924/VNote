package app.vnote;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class VNoteApplication {
    /** 启动同源客户端和账户接口。 */
    public static void main(String[] args) {
        SpringApplication.run(VNoteApplication.class, args);
    }
}
