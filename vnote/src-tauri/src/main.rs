#![windows_subsystem = "windows"]

mod storage;
use reqwest::{Client, Url};
use serde_json::{Value, json};
use std::{sync::Mutex, time::Duration};
use tauri::{Manager, State};
use tauri::tray::{TrayIconBuilder,TrayIconEvent,MouseButton,MouseButtonState};
use tauri::menu::{Menu,MenuItem};
use std::sync::atomic::{AtomicBool,Ordering};

struct Runtime {
    database: Mutex<rusqlite::Connection>,
    client: Client,
    hide_on_close: AtomicBool,
    tray_ready: bool,
}

// 仅操作当前用户的 VNote 启动项，默认关闭，由设置页明确启用。
#[tauri::command]
fn preferences(state:State<'_,Runtime>,startup:Option<bool>,tray:Option<bool>)->Result<Value,String>{
    use std::os::windows::process::CommandExt;
    let key=r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
    let system=std::env::var_os("SystemRoot").ok_or("无法定位系统目录")?;
    let reg=std::path::Path::new(&system).join("System32/reg.exe");
    let run=|args:&[&str]|std::process::Command::new(&reg).args(args).creation_flags(0x08000000)
        .output().map(|r|r.status.success()).map_err(|_|"无法访问启动项");
    if let Some(enabled)=startup {
        let exe=std::env::current_exe().map_err(|_|"路径无效")?;
        let value=format!("\"{}\"",exe.display());
        let ok=if enabled{run(&["add",key,"/v","VNote","/t","REG_SZ","/d",&value,"/f"])?}
            else{run(&["delete",key,"/v","VNote","/f"])?};
        if !ok{return Err("启动项修改失败，请检查系统策略".into());}
    }
    if let Some(enabled)=tray{
        if enabled&&!state.tray_ready{return Err("系统托盘不可用".into());}
        state.hide_on_close.store(enabled,Ordering::Relaxed);
    }
    Ok(json!({"startup":run(&["query",key,"/v","VNote"])?,"tray":state.hide_on_close.load(Ordering::Relaxed)}))
}

// 托盘加载失败时仍可正常打开主界面。
fn tray(app:&tauri::App)->tauri::Result<()>{
    let open=MenuItem::with_id(app,"open","打开微记",true,None::<&str>)?;
    let quit=MenuItem::with_id(app,"quit","退出微记",true,None::<&str>)?;
    let menu=Menu::with_items(app,&[&open,&quit])?;
    let show=|app:&tauri::AppHandle|{
        if let Some(w)=app.get_webview_window("main"){let _=w.show();let _=w.unminimize();let _=w.set_focus();}
    };
    TrayIconBuilder::new().icon(app.default_window_icon().expect("应用图标").clone())
      .tooltip("VNote 微记").menu(&menu).show_menu_on_left_click(false)
      .on_menu_event(move |app,event| match event.id.as_ref(){
        "open"=>show(app),
        "quit"=>{app.state::<Runtime>().hide_on_close.store(false,Ordering::Relaxed);
            if let Some(w)=app.get_webview_window("main"){let _=w.close();}},
        _=>()
      })
      .on_tray_icon_event(move |icon,event|if matches!(event,TrayIconEvent::Click{button:MouseButton::Left,button_state:MouseButtonState::Up,..}){show(icon.app_handle())})
      .build(app)?;
    Ok(())
}

// 明文 HTTP 仅用于本机或 RFC 1918 私网 IP，域名不通过 DNS 猜测归属。
fn endpoint(origin: &str) -> Result<Url,String> {
    let url = Url::parse(origin).map_err(|_| "服务地址无效")?;
    let local = matches!(url.host_str(),Some("127.0.0.1"|"localhost"|"[::1]"))
        || url.host_str().and_then(|host| host.parse::<std::net::Ipv4Addr>().ok())
            .is_some_and(|ip| ip.is_private());
    if !(url.scheme()=="https" || local && url.scheme()=="http") || !url.username().is_empty()
        || url.password().is_some() || url.query().is_some() || url.fragment().is_some() || url.path()!="/" {
        return Err("请输入 HTTPS 根地址，或使用本机、局域网私有 IPv4 的 HTTP 根地址".into());
    }
    Ok(url)
}

// 保存和发起请求共用同一套地址规则。
#[tauri::command]
fn validate_server(origin: String) -> Result<String,String> {
    Ok(endpoint(&origin)?.origin().ascii_serialization())
}

// 在主进程中保管会话，前端只能调用固定的业务接口。
#[tauri::command]
async fn api(state: State<'_, Runtime>, origin:String, path:String, method:String,
             account:String, body:Option<Value>) -> Result<Value,String> {
    let allowed=matches!((method.as_str(),path.as_str()),
        ("GET","session"|"sync"|"snapshot"|"devices")|("POST","code"|"login"|"logout"|"register"|"files"|"devices/revoke")|("PUT","sync"|"snapshot"))
        || method=="GET" && path.strip_prefix("files/").is_some_and(|id|id.len()==64&&id.bytes().all(|b|b.is_ascii_hexdigit()))
        || method=="GET" && path.strip_prefix("sync?after=").is_some_and(|v|v.parse::<u64>().is_ok());
    if !allowed {return Err("不支持的操作".into());}
    let url=endpoint(&origin)?.join(&format!("api/{path}")).map_err(|_|"地址错误")?;
    let mut req=state.client.request(method.parse().map_err(|_|"请求方法错误")?,url)
        .header("X-VNote","1").header("X-VNote-Account",account);
    if let Some(data)=body {req=req.json(&data);}
    let mut reply=req.send().await.map_err(|_|"无法连接服务，请检查网络和服务器地址")?;
    let status=reply.status().as_u16();
    let mut bytes=Vec::new();
    while let Some(chunk)=reply.chunk().await.map_err(|_|"读取响应失败")? {
        if bytes.len()+chunk.len()>32*1024*1024{return Err("响应超过限制".into());}
        bytes.extend_from_slice(&chunk);
    }
    let data:Value=serde_json::from_slice(&bytes).map_err(|_|"服务响应格式错误")?;
    Ok(json!({"status":status,"data":data}))
}

// 启动时创建用户专属数据目录，数据库初始化失败时避免写入临时副本。
fn main() {
    tauri::Builder::default().setup(|app|{
        // 显式指定独立目录时用于便携数据或回归测试，不改变系统默认用户目录。
        let dir=match std::env::var_os("VNOTE_DATA_DIR"){
            Some(path) if std::path::Path::new(&path).is_absolute()=>std::path::PathBuf::from(path),
            _=>app.path().app_local_data_dir()?,
        };
        std::fs::create_dir_all(&dir)?;
        let db=storage::open(&dir.join("vnote.sqlite3"))?;
        let client=Client::builder().user_agent("VNote/1.2.2").cookie_store(true).redirect(reqwest::redirect::Policy::none())
            .timeout(Duration::from_secs(20)).build()?;
        let tray_ready=tray(app).is_ok();
        app.manage(Runtime{database:Mutex::new(db),client,tray_ready,hide_on_close:AtomicBool::new(false)});
        Ok(())
    }).on_window_event(|window,event|{
        if let tauri::WindowEvent::CloseRequested{api,..}=event{
            if window.state::<Runtime>().hide_on_close.load(Ordering::Relaxed)&&window.hide().is_ok(){api.prevent_close();}
        }
    }).invoke_handler(tauri::generate_handler![storage::profile,api,preferences,validate_server])
      .run(tauri::generate_context!()).expect("VNote 启动失败");
}

#[test]
fn service_addresses() {
    assert_eq!(validate_server("http://192.168.56.10:8160/".into()).unwrap(),"http://192.168.56.10:8160");
    for host in ["10.0.0.1","172.16.0.1","172.31.255.254","localhost","[::1]"] {
        assert!(endpoint(&format!("http://{host}")).is_ok());
    }
    for addr in ["http://172.15.0.1","http://172.32.0.1","http://8.8.8.8","http://192.168.1.1/api",
                 "http://user@10.0.0.1","http://10.0.0.1?q=1","http://10.0.0.1#test","ftp://10.0.0.1"] {
        assert!(endpoint(addr).is_err());
    }
    assert!(endpoint("http://127.0.0.1:8160").is_ok());
    assert!(endpoint("https://notes.example.com").is_ok());
    assert!(endpoint("http://example.com").is_err());
    assert!(endpoint("https://user:pass@example.com/api").is_err());
}
