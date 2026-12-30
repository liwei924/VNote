use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value,json};
use std::path::Path;

// 独立命名空间隔离本机账号、不同服务器缓存及待上传的更改。
pub fn open(path:&Path)->rusqlite::Result<Connection>{
    let db=Connection::open(path)?;
    db.execute_batch("PRAGMA journal_mode=WAL;
        PRAGMA synchronous=FULL;
        CREATE TABLE IF NOT EXISTS profiles (
          space TEXT NOT NULL, name TEXT NOT NULL, revision INTEGER NOT NULL,
          doc TEXT NOT NULL, PRIMARY KEY(space,name)
        ) WITHOUT ROWID;")?;
    Ok(db)
}

// 前端不接受 SQL 语句，主进程串行化本地读写。
#[tauri::command]
pub fn profile(state:tauri::State<'_,super::Runtime>,space:String,op:String,
               name:String,expected:Option<Value>,data:Option<Value>)->Result<Value,String>{
    let mut db=state.database.lock().map_err(|_|"本机数据库不可用")?;
    access(&mut db,&space,&op,&name,expected.unwrap_or(Value::Null),data)
        .map_err(|_|"本机资料已更新或存储失败，请保留副本并重试".into())
}

// 在事务内比较版本或队列 ID，避免旧窗口覆盖新数据。
fn access(db:&mut Connection,space:&str,op:&str,name:&str,expected:Value,data:Option<Value>)->rusqlite::Result<Value>{
    if op=="names"{
        let mut stmt=db.prepare("SELECT name FROM profiles WHERE space=? ORDER BY name")?;
        let names=stmt.query_map([space],|r|r.get::<_,String>(0))?.collect::<Result<Vec<_>,_>>()?;
        return Ok(json!(names));
    }
    let tx=db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let row=tx.query_row("SELECT revision,doc FROM profiles WHERE space=? AND name=?",params![space,name],
        |r|Ok((r.get::<_,i64>(0)?,r.get::<_,String>(1)?))).optional()?;
    let (rev,old)=match row {
        Some((v,s))=>(v,serde_json::from_str::<Value>(&s).map_err(|_|rusqlite::Error::InvalidQuery)?),
        None=>(0,Value::Null)
    };
    if op=="read"{
        return Ok(if rev==0{Value::Null}else{json!({"name":name,"revision":rev,"data":old})});
    }
    let allowed=match op{
        "add"=>rev==0 && data.is_some(),
        "write"=>rev>0 && expected.as_i64()==Some(rev) && data.is_some(),
        "stage"=>expected==old["id"],
        _=>false
    };
    if !allowed{return Err(rusqlite::Error::InvalidQuery);}
    if let Some(ref value)=data{
        tx.execute("INSERT INTO profiles(space,name,revision,doc) VALUES(?,?,?,?)
                    ON CONFLICT(space,name) DO UPDATE SET revision=excluded.revision,doc=excluded.doc",
                    params![space,name,rev+1,value.to_string()])?;
    }else{
        tx.execute("DELETE FROM profiles WHERE space=? AND name=?",params![space,name])?;
    }
    tx.commit()?;
    Ok(if op=="add"{json!({"name":name,"revision":1,"data":data})}else{json!(rev+1)})
}

#[test]
fn stale_writes_are_rejected(){
    let mut db=open(Path::new(":memory:")).unwrap();
    let doc=json!({"id":"a","title":"本机待办"});
    access(&mut db,"local","add","甲",Value::Null,Some(doc.clone())).unwrap();
    assert!(access(&mut db,"local","write","甲",json!(0),Some(doc.clone())).is_err());
    access(&mut db,"cloud","stage","甲",Value::Null,Some(doc)).unwrap();
    assert!(access(&mut db,"cloud","stage","甲",json!("b"),None).is_err());
    access(&mut db,"cloud","stage","甲",json!("a"),None).unwrap();
    assert_eq!(access(&mut db,"local","names","",Value::Null,None).unwrap(),json!(["甲"]));
}

// 真实文件测试覆盖关闭连接后重新打开，以及相同邮箱在不同服务器间的隔离。
#[test]
fn pending_survives_restart() {
    let file = std::env::temp_dir().join(format!("vnote-{}-{}.sqlite3",
        std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
    let email="test@example.org";
    let pending=json!({"id":"change1","base":2,"doc":{"tasks":[{"title":"断网保存"}]}});
    {
        let mut db=open(&file).unwrap();
        access(&mut db,"server-a","stage",email,Value::Null,Some(pending.clone())).unwrap();
        access(&mut db,"local","add","工作",Value::Null,Some(json!({"notes":[]}))).unwrap();
        access(&mut db,"local","write","工作",json!(1),Some(json!({"notes":["测试"]}))).unwrap();
    }
    {
        let mut db=open(&file).unwrap();
        assert_eq!(access(&mut db,"server-a","read",email,Value::Null,None).unwrap()["data"],pending);
        assert!(access(&mut db,"server-b","read",email,Value::Null,None).unwrap().is_null());
        assert_eq!(access(&mut db,"local","read","工作",Value::Null,None).unwrap()["revision"],2);
    }
    std::fs::remove_file(file).unwrap();
}
