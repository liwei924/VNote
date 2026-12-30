package app.vnote;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.*;
import java.time.Instant;

// 传输对象不接受客户端指定的数据所属用户。
record EmailRequest(@NotBlank @Email @Size(max=254) String email) {}
record LoginRequest(@NotBlank @Email @Size(max=254) String email,
                    @NotBlank @Size(min=8,max=128) String password) {}
record RegisterRequest(@NotBlank @Email @Size(max=254) String email,
                       @NotBlank @Size(min=8,max=128) String password,
                       @NotNull @Pattern(regexp="[0-9]{6}") String code) {}
record BackupRequest(@NotNull @PositiveOrZero Long revision, @NotNull JsonNode data) {}
record Snapshot(long revision, Instant updated, JsonNode data) {}
record Identity(String email) {}
record Result(String message) {}
record Credential(String salt, String hash) {}
record Challenge(String code, Instant expires, int attempts) {}
record Window(Instant end, int count) {}
