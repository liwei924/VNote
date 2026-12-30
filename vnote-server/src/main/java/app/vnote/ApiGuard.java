package app.vnote;

import jakarta.servlet.*;
import jakarta.servlet.http.*;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import java.io.IOException;

@Component
class ApiGuard extends OncePerRequestFilter {
    /** 同源前端使用自定义请求头，拒绝跨站表单和无界请求体。 */
    @Override
    protected void doFilterInternal(HttpServletRequest req,HttpServletResponse res,FilterChain chain)
            throws IOException,ServletException {
        res.setHeader("X-Content-Type-Options","nosniff");
        res.setHeader("Cache-Control","no-store");
        res.setHeader("Content-Security-Policy","default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
        if (req.getRequestURI().startsWith("/api/")) {
            if (!"1".equals(req.getHeader("X-VNote")) || "cross-site".equals(req.getHeader("Sec-Fetch-Site"))) {
                res.sendError(403);
                return;
            }
            if (!"GET".equals(req.getMethod())) {
                long max=java.util.Set.of("/api/snapshot","/api/sync","/api/files").contains(req.getRequestURI())?16777216L:4096L;
                if (req.getContentLengthLong()<0 || req.getContentLengthLong()>max) {
                    res.sendError(413);
                    return;
                }
            }
        }
        chain.doFilter(req,res);
    }
}
