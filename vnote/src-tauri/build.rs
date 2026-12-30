fn main() {
    // HTML 和脚本与桌面程序一起发布，任何一项变化都需重新嵌入。
    for asset in ["index.html","app.js","calendar.js","profiles.js","account.js","editor.js","files.js",
        "sync.js","workspace.js","release.js","vnote.css","vnote.svg"] {
        println!("cargo:rerun-if-changed=../{asset}");
    }
    tauri_build::build()
}
