use learninglist_mcp::{db, server::LearningList};
use rmcp::{ServiceExt, transport::stdio};

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    if std::env::args().any(|a| a == "--version" || a == "-V") {
        println!("learninglist-mcp {}", env!("CARGO_PKG_VERSION"));
        return Ok(());
    }
    let path = db::default_path()
        .ok_or_else(|| anyhow::anyhow!("Can't find the database: APPDATA is not set"))?;
    // stdout carries the protocol; anything for people goes to stderr
    eprintln!("learninglist-mcp: reading {}", path.display());
    let service = LearningList::new(db::Store::new(path))
        .serve(stdio())
        .await?;
    service.waiting().await?;
    Ok(())
}
